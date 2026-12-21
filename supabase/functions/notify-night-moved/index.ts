// Invoked by a Postgres trigger when a planned game's time changes while
// other players have joined it. Tells them the old and the new time, so
// nobody stays on a game without noticing it moved.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendWebPush } from '../_shared/push.ts'
import { formatDayInBrussels, formatRangeInBrussels } from '../_shared/format.ts'

Deno.serve(async (req) => {
  const { nightId, moverId, oldStart, oldEnd } = await req.json()
  if (!nightId || !oldStart) {
    return new Response('nightId and oldStart are required', { status: 400 })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const { data: night, error: nightError } = await supabase
    .from('game_nights')
    .select('starts_at, ends_at')
    .eq('id', nightId)
    .single()
  if (nightError || !night) {
    return new Response('night not found', { status: 404 })
  }

  const { data: joined } = await supabase.from('night_players').select('player_id').eq('night_id', nightId)
  const playerIds = (joined ?? []).map((r) => r.player_id).filter((id) => id !== moverId)
  if (playerIds.length === 0) return new Response('nobody to tell')

  const { data: subs, error: subsError } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .in('player_id', playerIds)
  if (subsError) {
    console.error('failed to load subscriptions', subsError)
    return new Response('failed to load subscriptions', { status: 500 })
  }

  const oldDay = formatDayInBrussels(oldStart)
  const newDay = formatDayInBrussels(night.starts_at)
  const oldRange = formatRangeInBrussels(oldStart, oldEnd ?? null)
  const newRange = formatRangeInBrussels(night.starts_at, night.ends_at)
  const payload = {
    title: 'GAME TIME CHANGED',
    body: oldDay === newDay ? `${newDay} · ${oldRange} → ${newRange}` : `${oldDay} ${oldRange} → ${newDay} ${newRange}`,
    url: '/',
  }

  let sent = 0
  let failed = 0
  const expiredIds: string[] = []
  await Promise.all(
    (subs ?? []).map(async (sub) => {
      const result = await sendWebPush(sub, payload)
      if (result.ok) sent++
      else failed++
      if (result.expired) expiredIds.push(sub.id)
    }),
  )
  if (expiredIds.length > 0) {
    await supabase.from('push_subscriptions').delete().in('id', expiredIds)
  }

  return new Response(`devices ${subs?.length ?? 0}, sent ${sent}, failed ${failed}`)
})
