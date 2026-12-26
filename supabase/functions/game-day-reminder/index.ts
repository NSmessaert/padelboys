// Invoked by pg_cron at the UTC hours that can be 16:00 or 20:00 in Brussels
// (see the reminder_evening_before migration). dueReminder() checks the
// Brussels clock, so in both summer and winter only the right runs send
// anything. Pushes to every joined player of every due night that has a court.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendWebPush } from '../_shared/push.ts'
import { formatNightWhen } from '../_shared/format.ts'
import { dueReminder } from '../_shared/reminders.ts'

Deno.serve(async () => {
  const now = new Date()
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

  const expiredIds: string[] = []
  for (const night of nights ?? []) {
    const due = dueReminder(night.starts_at, now)
    if (!due) continue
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

    const payload = {
      title: due === 'today' ? 'GAME NIGHT TODAY' : 'GAME TOMORROW',
      body: `${formatNightWhen(night.starts_at)} · see you there`,
      url: '/',
    }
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
