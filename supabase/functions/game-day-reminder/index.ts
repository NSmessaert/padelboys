// Invoked by pg_cron at 14:00 and 15:00 UTC (see the reminder_at_16_brussels
// migration). Only the run that lands on 16:00 in Brussels sends anything, so
// the reminder goes out at 16:00 local time in both summer and winter. Pushes
// to every joined player of every night later today that has a court.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendWebPush } from '../_shared/push.ts'
import { hourInBrussels, isTodayInBrussels } from '../_shared/format.ts'

const REMINDER_HOUR = 16

Deno.serve(async () => {
  const now = new Date()
  if (hourInBrussels(now) !== REMINDER_HOUR) {
    return new Response(`not ${REMINDER_HOUR}:00 in Brussels, skipping`, { status: 200 })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const { data: nights, error: nightsError } = await supabase
    .from('game_nights')
    .select('id, starts_at, night_players(player_id)')
    .eq('status', 'upcoming')
    .eq('court_booked', true)
  if (nightsError) {
    console.error('failed to load game nights', nightsError)
    return new Response('failed to load game nights', { status: 500 })
  }

  // Today's nights that haven't started yet: a morning game is already over
  // by the time this runs.
  const todays = (nights ?? []).filter((n) => isTodayInBrussels(n.starts_at, now) && new Date(n.starts_at) > now)

  const expiredIds: string[] = []
  for (const night of todays) {
    const playerIds = (night.night_players ?? []).map((np) => np.player_id)
    if (playerIds.length === 0) continue

    const { data: subs, error: subsError } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .in('player_id', playerIds)
    if (subsError) {
      console.error('failed to load subscriptions', subsError)
      continue
    }

    const payload = { title: 'GAME NIGHT TODAY', body: "tonight's the night — see you there", url: '/' }
    await Promise.all(
      (subs ?? []).map(async (sub) => {
        const result = await sendWebPush(sub, payload)
        if (result.expired) expiredIds.push(sub.id)
      }),
    )
  }

  if (expiredIds.length > 0) {
    await supabase.from('push_subscriptions').delete().in('id', expiredIds)
  }

  return new Response('ok')
})
