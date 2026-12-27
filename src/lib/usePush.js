import { useEffect, useState } from 'react'
import { getPushSubscription, isPushSupported, subscribeToPush, unsubscribeFromPush } from './push.js'

// Notifications on this device, shared by every place that offers them.
// `status`:
//   null           still finding out
//   'unavailable'  this browser can't; on an iPhone only the app on the home
//                  screen can
//   'blocked'      turned down before; only the phone's settings can undo it
//   'off' / 'on'
export function usePush(playerId) {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function refresh() {
    if (!isPushSupported()) return setStatus('unavailable')
    if (Notification.permission === 'denied') return setStatus('blocked')
    const subscription = await getPushSubscription()
    setStatus(subscription ? 'on' : 'off')
  }

  useEffect(() => {
    if (!playerId) return
    refresh().catch((err) => console.error('failed to read the push subscription', err))
  }, [playerId])

  async function run(change) {
    setBusy(true)
    setFailed(false)
    try {
      await change()
    } catch (err) {
      console.error('failed to change push notifications', err)
      setFailed(true)
    }
    await refresh().catch(() => {})
    setBusy(false)
  }

  return {
    status,
    busy,
    failed,
    turnOn: () => run(subscribeToPush),
    turnOff: () => run(unsubscribeFromPush),
  }
}
