import { useState } from 'react'
import { sanitizeUsername } from '../lib/identity.js'

// Four stages, in order: the add-to-home-screen hint (once per device), sign
// in with Google, then — only on an account's first login — pick a username,
// which creates that account's player, and finally wait until the admin lets
// that player in.
export default function Onboarding({ stage, onPwaContinue, onSignIn, onCreatePlayer, onCheckAgain, onSignOut }) {
  return (
    <div className="ob on">
      <div className="starfield">
        <div className="stars s1"></div>
        <div className="stars s2"></div>
      </div>
      {stage === 'pwa' && <PwaHint onContinue={onPwaContinue} />}
      {stage === 'signin' && <SignIn onSignIn={onSignIn} />}
      {stage === 'create' && <CreatePlayer onCreate={onCreatePlayer} onSignOut={onSignOut} />}
      {stage === 'waiting' && <Waiting onCheckAgain={onCheckAgain} onSignOut={onSignOut} />}
    </div>
  )
}

function PwaHint({ onContinue }) {
  return (
    <>
      <div className="obtitle p2">
        GET THE
        <br />
        FULL EXPERIENCE
      </div>
      <div className="box">
        <div className="steps">
          1. TAP <b>⊞ SHARE</b> IN SAFARI
          <br />
          2. PICK <b>ADD TO HOME SCREEN</b>
        </div>
        <div className="obnote">needed for notifications · shown once</div>
      </div>
      <div className="obrow">
        <button className="shuf" onClick={onContinue}>DONE</button>
        <button className="shuf ghost" onClick={onContinue}>LATER</button>
      </div>
    </>
  )
}

function SignIn({ onSignIn }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function handleClick() {
    setBusy(true)
    setFailed(false)
    // On success the browser leaves for Google, so only a failure returns here.
    const ok = await onSignIn()
    if (!ok) {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <>
      <div className="obtitle p2">PLAYER LOGIN</div>
      <div className="box">
        <button className="shuf" onClick={handleClick} disabled={busy}>
          {busy ? 'LOADING…' : 'SIGN IN WITH GOOGLE'}
        </button>
        {failed && <div className="obnote" style={{ color: 'var(--pink)' }}>COULD NOT REACH GOOGLE — TRY AGAIN</div>}
        <div className="obnote" style={{ marginTop: 10 }}>first time? you pick a username next</div>
      </div>
    </>
  )
}

function CreatePlayer({ onCreate, onSignOut }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (name.length === 0) return
    setBusy(true)
    setError('')
    const result = await onCreate(name)
    if (result !== 'ok') {
      setError(result === 'taken' ? 'NAME TAKEN' : 'SOMETHING WENT WRONG — TRY AGAIN')
      setBusy(false)
    }
  }

  return (
    <>
      <div className="obtitle p2">NEW PLAYER</div>
      <form className="box" onSubmit={handleSubmit}>
        <div className="obnote" style={{ marginBottom: 10 }}>PICK A USERNAME (max 9)</div>
        <input
          className="pxinput p2"
          maxLength={9}
          spellCheck="false"
          autoComplete="off"
          autoFocus
          value={name}
          onChange={(e) => {
            setName(sanitizeUsername(e.target.value))
            setError('')
          }}
        />
        {error && <div className="obnote" style={{ color: 'var(--pink)' }}>{error}</div>}
        <div className="obrow">
          <button type="submit" className="shuf" disabled={busy || name.length === 0}>CREATE</button>
          <button type="button" className="shuf ghost" onClick={onSignOut}>SIGN OUT</button>
        </div>
      </form>
    </>
  )
}

// The account exists but the admin hasn't let it in yet. Approval arrives live
// over realtime; CHECK AGAIN is there for when the socket was asleep.
function Waiting({ onCheckAgain, onSignOut }) {
  return (
    <>
      <div className="obtitle p2">
        ALMOST
        <br />
        THERE
      </div>
      <div className="box">
        <div className="obnote" style={{ marginBottom: 10 }}>WAITING FOR THE ADMIN TO LET YOU IN</div>
        <div className="obnote">ask in the group chat if it takes a while</div>
        <div className="obrow">
          <button type="button" className="shuf" onClick={onCheckAgain}>CHECK AGAIN</button>
          <button type="button" className="shuf ghost" onClick={onSignOut}>SIGN OUT</button>
        </div>
      </div>
    </>
  )
}
