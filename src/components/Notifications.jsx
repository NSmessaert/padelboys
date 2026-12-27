import { useState } from 'react'
import { isPushPromptSnoozed, snoozePushPrompt } from '../lib/identity.js'

// The notifications switch, or what to do first when it can't be used yet.
export function PushSwitch({ push }) {
  if (push.status === null) return null
  if (push.status === 'unavailable') {
    return (
      <div className="note">
        First put the app on your home screen: tap <b>SHARE</b> in Safari, then <b>ADD TO HOME SCREEN</b>. Open it from there to turn on notifications.
      </div>
    )
  }
  if (push.status === 'blocked') {
    return <div className="note">Notifications are blocked. Allow them for this app in your phone's settings, then open the app again.</div>
  }

  const on = push.status === 'on'
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        className={`pushswitch p2 ${on ? 'on' : ''}`}
        disabled={push.busy}
        onClick={on ? push.turnOff : push.turnOn}
      >
        NOTIFICATIONS
        <span className="track" aria-hidden="true"><i /></span>
      </button>
      {push.failed && <div className="note">★ THAT DIDN'T WORK — TRY AGAIN</div>}
    </>
  )
}

// On the home tab, for as long as this device gets no notifications. NOT NOW
// hides it for a week.
export function PushPrompt({ push }) {
  const [snoozed, setSnoozed] = useState(() => isPushPromptSnoozed())
  if (snoozed || !['off', 'unavailable'].includes(push.status)) return null

  function handleSnooze() {
    snoozePushPrompt()
    setSnoozed(true)
  }

  return (
    <section>
      <div className="box pushprompt">
        <div className="title p2">DON'T MISS A GAME</div>
        <div className="hint">Hear it when someone proposes a game or when there's one spot left.</div>
        <PushSwitch push={push} />
        <button type="button" className="linkbtn" onClick={handleSnooze}>not now</button>
      </div>
    </section>
  )
}
