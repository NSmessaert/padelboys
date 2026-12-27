// Invoked by a Postgres trigger right after a game night is inserted, with its
// nightId, or by propose_times() with the voteId of several times to pick from.
// Pushes to every subscribed device except the planner's own.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendWebPush } from '../_shared/push.ts'
import { formatDayInBrussels, formatRangeInBrussels } from '../_shared/format.ts'

Deno.serve(async (req) => {
  const { nightId, voteId, plannerId } = await req.json()
  if ((!nightId && !voteId) || !plannerId) {
    return new Response('nightId or voteId, and plannerId are required', { status: 400 })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const { data: nights, error: nightError } = await supabase
    .from('game_nights')
    .select('starts_at')
    .eq(voteId ? 'vote_id' : 'id', voteId ?? nightId)
    .order('starts_at')
  if (nightError || !nights?.length) {
    return new Response('night not found', { status: 404 })
  }

  const { data: planner } = await supabase.from('players').select('name').eq('id', plannerId).maybeSingle()

  const { data: subs, error: subsError } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .neq('player_id', plannerId)
  if (subsError) {
    console.error('failed to load subscriptions', subsError)
    return new Response('failed to load subscriptions', { status: 500 })
  }

  const name = planner?.name ?? 'Someone'
  const day = formatDayInBrussels(nights[0].starts_at)
  const oneDay = nights.every((n) => formatDayInBrussels(n.starts_at) === day)
  let title = `PADEL ON ${day}, ${formatRangeInBrussels(nights[0].starts_at, null)}?`
  let body = `${name} is in. Are you?`
  if (voteId && oneDay) {
    title = `PADEL ON ${day}?`
    body = `${name} proposed ${nights.length} times. Choose the ones you can make.`
  } else if (voteId) {
    title = 'PADEL: MULTIPLE DAYS PROPOSED'
    body = `${name} proposed ${nights.length} times. Take a look and choose the ones you can make.`
  }
  const payload = { title, body, url: '/' }

  const expiredIds: string[] = []
  await Promise.all(
    (subs ?? []).map(async (sub) => {
      const result = await sendWebPush(sub, payload)
      if (result.expired) expiredIds.push(sub.id)
    }),
  )

  if (expiredIds.length > 0) {
    await supabase.from('push_subscriptions').delete().in('id', expiredIds)
  }

  return new Response('ok')
})
