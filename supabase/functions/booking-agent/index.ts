// The booking agent's only door into the app. The agent runs on the admin's
// own machine with the admin's sign-in to the external booking tool; it never
// gets a database key.
// It authenticates with AGENT_SECRET (a Supabase function secret) and can do
// exactly four things:
//
//   { "action": "tasks" }
//       booking requests that need work: requested, queued, cancel_requested
//   { "action": "report", "id": "...", "from": "requested", "status": "booked",
//     "court": 1, "external_booking_id": 14600, "message": "..." }
//       the outcome for one request. `from` is the status the agent acted on;
//       if a player changed the row in the meantime (e.g. cancelled while the
//       agent was booking), nothing is written and the reply says so, so the
//       agent can undo what it did in the booking tool.
//   { "action": "availability", "options": [ ... ], "days": [ ... ] }
//       when a court is free, as the agent's booking script computes it:
//       options = possible match starts, days = which courts are free per half
//       hour.
//       Also tells the players of a planned game, once, when no court is
//       free for its slot any more.
//   { "action": "signed_out" }
//       the sign-in to the booking tool has expired, so nothing can be
//       booked: push to the admin. The agent sends this once per expiry, and
//       again only when `notified` in the reply is 0 because no push got
//       through.
//
// Deploy without Supabase's JWT check (the agent has no Supabase login):
//   npx supabase functions deploy booking-agent --no-verify-jwt
import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { PushPayload } from '../_shared/push.ts'
import { formatNightWhen } from '../_shared/format.ts'
import { slotFreeCourts, type SnapshotDay } from '../_shared/slots.ts'

const ALLOWED: Record<string, string[]> = {
  requested: ['queued', 'booked', 'failed'],
  queued: ['queued', 'booked', 'failed'],
  cancel_requested: ['cancel_requested', 'cancelled'],
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// Constant-time comparison, so the secret can't be guessed byte by byte.
function sameSecret(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a)
  const eb = new TextEncoder().encode(b)
  let diff = ea.length ^ eb.length
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0)
  return diff === 0
}

// Push is loaded lazily and never allowed to fail a report: a misconfigured
// VAPID secret should cost a notification, not a booking. Returns how many
// devices it reached.
async function pushToPlayers(supabase: SupabaseClient, playerIds: string[], payload: PushPayload): Promise<number> {
  if (playerIds.length === 0) return 0
  let sendWebPush: typeof import('../_shared/push.ts').sendWebPush
  try {
    ;({ sendWebPush } = await import('../_shared/push.ts'))
  } catch (err) {
    console.error('push is not configured, skipping notification', err)
    return 0
  }
  const { data: subs, error } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .in('player_id', playerIds)
  if (error) {
    console.error('failed to load subscriptions', error)
    return 0
  }
  const expired: string[] = []
  let reached = 0
  await Promise.all(
    (subs ?? []).map(async (sub) => {
      const result = await sendWebPush(sub, payload)
      if (result.ok) reached++
      if (result.expired) expired.push(sub.id)
    }),
  )
  if (expired.length > 0) await supabase.from('push_subscriptions').delete().in('id', expired)
  return reached
}

async function joinedPlayerIds(supabase: SupabaseClient, nightId: string | null): Promise<string[]> {
  if (!nightId) return []
  const { data } = await supabase.from('night_players').select('player_id').eq('night_id', nightId)
  return (data ?? []).map((r) => r.player_id)
}

async function adminIds(supabase: SupabaseClient): Promise<string[]> {
  const { data } = await supabase.from('players').select('id').eq('is_admin', true)
  return (data ?? []).map((r) => r.id)
}

async function report(supabase: SupabaseClient, body: Record<string, unknown>) {
  const { id, from, status } = body as { id?: string; from?: string; status?: string }
  if (!id || !from || !status || !(from in ALLOWED) || !ALLOWED[from].includes(status)) {
    return json({ error: `can't go from ${from} to ${status}` }, 400)
  }
  const court = body.court == null ? null : Number(body.court)
  const externalId = body.external_booking_id == null ? null : Number(body.external_booking_id)
  if (status === 'booked' && (![1, 2].includes(court as number) || !Number.isInteger(externalId))) {
    return json({ error: 'a booked court needs court (1 or 2) and external_booking_id' }, 400)
  }
  const message = typeof body.message === 'string' ? body.message.slice(0, 200) : null

  const update: Record<string, unknown> = { status, message, updated_at: new Date().toISOString() }
  if (status === 'booked') {
    update.court = court
    update.external_booking_id = externalId
  }

  // Only write if nobody changed the row since the agent fetched it.
  const { data: rows, error } = await supabase
    .from('court_bookings')
    .update(update)
    .eq('id', id)
    .eq('status', from)
    .select('id, night_id, starts_at, status, court, requested_by')
  if (error) {
    console.error('report failed', error)
    return json({ error: `database error: ${error.message}` }, 500)
  }
  if (!rows || rows.length === 0) {
    const { data: current } = await supabase.from('court_bookings').select('status').eq('id', id).maybeSingle()
    return json({ ok: false, current: current?.status ?? 'gone' }, 409)
  }

  const row = rows[0]
  const when = formatNightWhen(row.starts_at)
  if (status === 'booked') {
    if (row.night_id) await supabase.from('game_nights').update({ court_booked: true }).eq('id', row.night_id)
    await pushToPlayers(supabase, await joinedPlayerIds(supabase, row.night_id), {
      title: 'COURT BOOKED',
      body: `${when} · COURT ${row.court}`,
      url: '/',
    })
  } else if (status === 'failed') {
    const who = new Set([...(row.requested_by ? [row.requested_by] : []), ...(await adminIds(supabase))])
    await pushToPlayers(supabase, [...who], {
      title: 'BOOKING FAILED',
      body: message ? `${when} · ${message}` : when,
      url: '/',
    })
  } else if (status === 'cancelled' && from === 'cancel_requested') {
    if (row.night_id) await supabase.from('game_nights').update({ court_booked: false }).eq('id', row.night_id)
    await pushToPlayers(supabase, await joinedPlayerIds(supabase, row.night_id), {
      title: 'COURT CANCELLED',
      body: when,
      url: '/',
    })
  }
  return json({ ok: true, status })
}

async function saveAvailability(supabase: SupabaseClient, body: Record<string, unknown>) {
  const options = body.options
  if (!Array.isArray(options) || options.length > 2000) {
    return json({ error: 'options must be a list (at most 2000 entries)' }, 400)
  }
  // Keep only the fields the app shows; anything else the agent sends is dropped.
  const clean = options
    .filter((o) => o && typeof o === 'object')
    .map((o) => ({
      date: String(o.date ?? ''),
      start: String(o.start ?? ''),
      end: String(o.end ?? ''),
      minutes: Number(o.minutes ?? 0),
      courts_free: Array.isArray(o.courts_free) ? o.courts_free.map(Number).filter((c: number) => c === 1 || c === 2) : [],
    }))
    .filter((o) => /^\d{4}-\d{2}-\d{2}$/.test(o.date) && /^\d{2}:\d{2}$/.test(o.start) && /^\d{2}:\d{2}$/.test(o.end))
  const counts = (v: unknown) =>
    Array.isArray(v) ? v.slice(0, 48).map((n: unknown) => (n === 1 || n === 2 ? n : 0)) : []
  const courtList = (v: unknown) => (Array.isArray(v) ? [1, 2].filter((c) => v.includes(c)) : [])
  const rawDays = Array.isArray(body.days) ? body.days.slice(0, 60) : []
  const days = rawDays
    .filter((d) => d && typeof d === 'object')
    .map((d) => ({
      date: String(d.date ?? ''),
      start: String(d.start ?? ''),
      free: counts(d.free),
      ...(Array.isArray(d.courts) ? { courts: d.courts.slice(0, 48).map(courtList) } : {}),
    }))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && /^\d{2}:\d{2}$/.test(d.start))
  const { error } = await supabase
    .from('court_availability')
    .upsert({ id: 1, options: clean, days, updated_at: new Date().toISOString() })
  if (error) {
    console.error('saving availability failed', error)
    return json({ error: `database error: ${error.message}` }, 500)
  }
  let taken = 0
  try {
    taken = await noticeTakenSlots(supabase, days)
  } catch (err) {
    console.error('checking planned games against availability failed', err)
  }
  return json({ ok: true, saved: clean.length, days: days.length, newly_taken: taken })
}

// Planned games whose slot no court can hold any more: push to their players
// once, and clear the note when a court frees up again. Games with a booking
// request in flight are left to the agent, which reports BOOKING FAILED itself.
// The times of a vote are skipped: there are others to pick from, and the app
// shows which ones still have a court.
async function noticeTakenSlots(supabase: SupabaseClient, days: SnapshotDay[]): Promise<number> {
  const { data: nights, error } = await supabase
    .from('game_nights')
    .select('id, starts_at, ends_at, slot_taken_notified')
    .eq('status', 'upcoming')
    .eq('court_booked', false)
    .is('vote_id', null)
    .gt('starts_at', new Date().toISOString())
  if (error) throw error
  if (!nights?.length) return 0

  const { data: inFlight } = await supabase
    .from('court_bookings')
    .select('night_id')
    .in('night_id', nights.map((n) => n.id))
    .in('status', ['requested', 'queued', 'booked', 'cancel_requested'])
  const busy = new Set((inFlight ?? []).map((r) => r.night_id))

  let newlyTaken = 0
  for (const night of nights) {
    if (busy.has(night.id)) continue
    const free = slotFreeCourts(days, night.starts_at, night.ends_at)
    if (free === null) continue
    if (free === 0 && !night.slot_taken_notified) {
      newlyTaken++
      await supabase.from('game_nights').update({ slot_taken_notified: true }).eq('id', night.id)
      await pushToPlayers(supabase, await joinedPlayerIds(supabase, night.id), {
        title: 'NO COURT FREE ANYMORE',
        body: `${formatNightWhen(night.starts_at)} · pick another time or drop it`,
        url: '/',
      })
    } else if (free > 0 && night.slot_taken_notified) {
      await supabase.from('game_nights').update({ slot_taken_notified: false }).eq('id', night.id)
    }
  }
  return newlyTaken
}

async function signedOut(supabase: SupabaseClient) {
  const notified = await pushToPlayers(supabase, await adminIds(supabase), {
    title: 'BOOKING SIGN-IN EXPIRED',
    body: 'No courts can be booked until you sign in again on your laptop.',
    url: '/',
  })
  return json({ ok: true, notified })
}

Deno.serve(async (req) => {
  try {
    return await handle(req)
  } catch (err) {
    console.error('booking-agent failed', err)
    return json({ error: err instanceof Error ? err.message : String(err) }, 500)
  }
})

async function handle(req: Request): Promise<Response> {
  const secret = Deno.env.get('AGENT_SECRET') ?? ''
  if (secret.length < 32 || !sameSecret(req.headers.get('x-agent-secret') ?? '', secret)) {
    return json({ error: 'unauthorised' }, 401)
  }
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'body must be JSON' }, 400)
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  switch (body.action) {
    case 'tasks': {
      const { data, error } = await supabase
        .from('court_bookings')
        .select('id, status, starts_at, ends_at, court, external_booking_id, requested_at')
        .in('status', ['requested', 'queued', 'cancel_requested'])
        .order('requested_at')
      if (error) {
        console.error('loading tasks failed', error)
        return json({ error: `database error: ${error.message}` }, 500)
      }
      return json({ tasks: data ?? [] })
    }
    case 'report':
      return report(supabase, body)
    case 'availability':
      return saveAvailability(supabase, body)
    case 'signed_out':
      return signedOut(supabase)
    default:
      return json({ error: 'unknown action' }, 400)
  }
}
