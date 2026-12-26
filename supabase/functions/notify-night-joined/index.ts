// Invoked by a Postgres trigger right after a player joins a game night.
// Pushes to every subscribed device except the joiner's own. When one spot is
// left, whoever isn't in the game yet hears that instead of who joined.
//
// In a vote everyone says yes to several times, so there only the last spot
// and the time that wins are worth a push.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendWebPush } from '../_shared/push.ts'
import { formatDayInBrussels, formatNightWhen, formatRangeInBrussels } from '../_shared/format.ts'

const NIGHT_CAP = 4

Deno.serve(async (req) => {
  const { nightId, playerId } = await req.json()
  if (!nightId || !playerId) {
    return new Response('nightId and playerId are required', { status: 400 })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const { data: night, error: nightError } = await supabase
    .from('game_nights')
    .select('starts_at, court_booked, vote_id, night_players(player_id, players(name)), court_bookings(status, auto)')
    .eq('id', nightId)
    .single()
  if (nightError || !night) {
    return new Response('night not found', { status: 404 })
  }

  const { data: player, error: playerError } = await supabase
    .from('players')
    .select('name')
    .eq('id', playerId)
    .single()
  if (playerError || !player) {
    return new Response('player not found', { status: 404 })
  }

  const { data: subs, error: subsError } = await supabase
    .from('push_subscriptions')
    .select('id, player_id, endpoint, p256dh, auth')
    .neq('player_id', playerId)
  if (subsError) {
    console.error('failed to load subscriptions', subsError)
    return new Response('failed to load subscriptions', { status: 500 })
  }

  const when = formatNightWhen(night.starts_at)
  const joinedIds = new Set(night.night_players.map((np) => np.player_id))
  const joined = {
    title: `${player.name} JOINED`,
    body: `${when} · ${joinedIds.size}/${NIGHT_CAP}`,
    url: '/',
  }
  const lastSpot = {
    title: '1 SPOT LEFT',
    body: night.court_booked ? `${when} · COURT BOOKED` : when,
    url: '/',
  }
  const names = night.night_players.flatMap((np) => np.players).map((p) => p.name)
  const gameOn = {
    title: `GAME ON: ${formatDayInBrussels(night.starts_at)}, ${formatRangeInBrussels(night.starts_at, null)}`,
    body: `With ${names.slice(0, -1).join(', ')} and ${names.at(-1)}.`,
    url: '/',
  }
  const oneLeft = joinedIds.size === NIGHT_CAP - 1
  // Booked by hand before it was full: the vote is over and this is a normal
  // game. (At 4 players the automatic request is what decides the vote.)
  const bookedEarly =
    night.court_booked || night.court_bookings.some((b) => !b.auto && ['requested', 'queued'].includes(b.status))
  const voting = night.vote_id !== null && !bookedEarly

  function payloadFor(playerId: string) {
    if (voting && joinedIds.size >= NIGHT_CAP) return gameOn
    if (oneLeft && !joinedIds.has(playerId)) return lastSpot
    return voting ? null : joined
  }

  const expiredIds: string[] = []
  await Promise.all(
    (subs ?? []).map(async (sub) => {
      const payload = payloadFor(sub.player_id)
      if (!payload) return
      const result = await sendWebPush(sub, payload)
      if (result.expired) expiredIds.push(sub.id)
    }),
  )

  if (expiredIds.length > 0) {
    await supabase.from('push_subscriptions').delete().in('id', expiredIds)
  }

  return new Response('ok')
})
