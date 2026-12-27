import { useEffect, useRef, useState } from 'react'
import Avatar from './Avatar.jsx'
import { sanitizeUsername } from '../lib/identity.js'
import { PushSwitch } from './Notifications.jsx'
import AvatarEditor from './AvatarEditor.jsx'

const SAVE_DEBOUNCE_MS = 500

export default function Account({
  me,
  email,
  waiting = [],
  roster = [],
  push,
  onSetCanBook,
  onApprovePlayer,
  onDeclinePlayer,
  onRename,
  onAvatarChange,
  onSignOut,
}) {
  const [name, setName] = useState(me?.name ?? '')
  const [message, setMessage] = useState('')
  const [editingAvatar, setEditingAvatar] = useState(false)
  const saveTimer = useRef(null)

  useEffect(() => {
    setName(me?.name ?? '')
    setMessage('')
    clearTimeout(saveTimer.current)
  }, [me?.id])

  useEffect(() => () => clearTimeout(saveTimer.current), [])

  if (!me) return null

  function handleChange(e) {
    const next = sanitizeUsername(e.target.value)
    setName(next)
    clearTimeout(saveTimer.current)
    if (next.length === 0) return
    saveTimer.current = setTimeout(() => {
      onRename(next).then((ok) => setMessage(ok ? '★ SAVED' : '★ NAME TAKEN'))
    }, SAVE_DEBOUNCE_MS)
  }

  return (
    <>
      {waiting.length > 0 && <WaitingPlayers waiting={waiting} onApprove={onApprovePlayer} onDecline={onDeclinePlayer} />}
      <section>
        <h2 className="p2">ACCOUNT</h2>
        <div className="box">
          <div className="me">
            <Avatar player={me} />
          </div>
          <div className="hint">USERNAME (max 9):</div>
          <input
            className="pxinput p2"
            maxLength={9}
            spellCheck="false"
            autoComplete="off"
            value={name}
            onChange={handleChange}
          />
          <div className="note">{message}</div>
          <div className="hint" style={{ marginTop: 16 }}>YOUR AVATAR:</div>
          {editingAvatar ? (
            <>
              <AvatarEditor me={me} onAvatarChange={onAvatarChange} />
              <button type="button" className="editav done" onClick={() => setEditingAvatar(false)}>
                <span className="ic">✓</span> DONE
              </button>
            </>
          ) : (
            <button type="button" className="editav" onClick={() => setEditingAvatar(true)}>
              <span className="ic">✎</span> EDIT AVATAR
            </button>
          )}
        </div>
      </section>
      {roster.length > 1 && <BookingRights roster={roster} onSetCanBook={onSetCanBook} />}
      <section>
        <h2 className="p2">NOTIFICATIONS</h2>
        <div className="box">
          <PushSwitch push={push} />
        </div>
      </section>
      <section>
        <h2 className="p2">SIGNED IN</h2>
        <div className="box">
          {email && <div className="note" style={{ marginBottom: 10 }}>{email}</div>}
          <button className="shuf ghost" onClick={onSignOut}>⏻ SIGN OUT</button>
        </div>
      </section>
    </>
  )
}

// Admin only (App passes an empty list to everyone else): new accounts that
// signed in with Google and are waiting to be let in.
function WaitingPlayers({ waiting, onApprove, onDecline }) {
  const [busyId, setBusyId] = useState(null)

  async function act(fn, id) {
    setBusyId(id)
    await fn(id)
    setBusyId(null)
  }

  return (
    <section>
      <h2 className="p2">WAITING TO JOIN</h2>
      <div className="box">
        {waiting.map((p) => (
          <div key={p.id} className="waitrow">
            <div className="who">
              <Avatar player={p} />
              <span className="p2">{p.name}</span>
            </div>
            <div className="obrow">
              <button className="shuf" disabled={busyId === p.id} onClick={() => act(onApprove, p.id)}>LET IN</button>
              <button className="shuf ghost" disabled={busyId === p.id} onClick={() => act(onDecline, p.id)}>DECLINE</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

// Admin only (App passes an empty roster to everyone else): who may tap BOOK.
// Courts are booked in the admin's name, so the admin always can.
function BookingRights({ roster, onSetCanBook }) {
  const [busyId, setBusyId] = useState(null)

  async function toggle(p) {
    setBusyId(p.id)
    await onSetCanBook(p.id, !p.can_book)
    setBusyId(null)
  }

  return (
    <section>
      <h2 className="p2">COURT BOOKING</h2>
      <div className="box">
        <div className="note" style={{ marginTop: 0, marginBottom: 10 }}>who may book courts (in your name)</div>
        {roster
          .filter((p) => !p.is_admin)
          .map((p) => (
            <div key={p.id} className="loggedset">
              <span>{p.name}</span>
              <button
                type="button"
                className={p.can_book ? 'joinbtn' : 'calbtn'}
                disabled={busyId === p.id}
                onClick={() => toggle(p)}
              >
                {p.can_book ? 'CAN BOOK' : 'NO'}
              </button>
            </div>
          ))}
      </div>
    </section>
  )
}
