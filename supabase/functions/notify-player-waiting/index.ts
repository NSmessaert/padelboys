// Invoked by a Postgres trigger when a new account lands in the waiting room.
// Pushes to the admin's devices so they can let the player in.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendWebPush } from '../_shared/push.ts'

Deno.serve(async (req) => {
  const { playerId } = await req.json()
  if (!playerId) {
    return new Response('playerId is required', { status: 400 })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const { data: player, error: playerError } = await supabase
    .from('players')
    .select('name, approved')
    .eq('id', playerId)
    .single()
  if (playerError || !player) {
    return new Response('player not found', { status: 404 })
  }
  if (player.approved) {
    return new Response('already approved')
  }

  const { data: admins } = await supabase.from('players').select('id').eq('is_admin', true)
  const adminIds = (admins ?? []).map((a) => a.id)
  if (adminIds.length === 0) return new Response('no admin')

  const { data: subs, error: subsError } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .in('player_id', adminIds)
  if (subsError) {
    console.error('failed to load subscriptions', subsError)
    return new Response('failed to load subscriptions', { status: 500 })
  }

  const payload = {
    title: `${player.name} WANTS TO JOIN`,
    body: 'let them in from the account tab',
    url: '/',
  }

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
