import { useState } from 'react'
import Avatar from './Avatar.jsx'
import SetEntry, { LoggedSet } from './SetEntry.jsx'
import { teamNames } from '../lib/nights.js'

// datetime-local wants "YYYY-MM-DDTHH:mm" in local time, not UTC.
function nowForInput() {
  const now = new Date()
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset())
  return now.toISOString().slice(0, 16)
}

export default function AdminHistory({ players, onAddHistory }) {
  const [open, setOpen] = useState(false)
  const [when, setWhen] = useState(nowForInput)
  const [playedIds, setPlayedIds] = useState([])
  const [pendingSets, setPendingSets] = useState([])
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  function reset() {
    setPendingSets([])
    setPlayedIds([])
    setMessage('')
    setWhen(nowForInput())
  }

  function togglePlayer(id) {
    setPlayedIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]))
  }

  function addSet(set) {
    setPendingSets((prev) => [...prev, set])
    setMessage('')
    return true
  }

  function removeSet(index) {
    setPendingSets((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleSaveNight() {
    if (pendingSets.length === 0) {
      setMessage('ADD AT LEAST 1 SET!')
      return
    }
    // Clearing the date field leaves an empty string.
    if (!when) {
      setMessage('PICK A DATE AND TIME!')
      return
    }
    setSaving(true)
    const ok = await onAddHistory(new Date(when), pendingSets)
    setSaving(false)
    if (!ok) {
      setMessage('FAILED TO SAVE — TRY AGAIN')
      return
    }
    reset()
    setOpen(false)
  }

  if (!open) {
    return (
      <div className="box soon">
        <button className="shuf ghost" onClick={() => setOpen(true)}>+ ADD PAST GAME</button>
      </div>
    )
  }

  return (
    <div className="box">
      <div className="hint">WHEN:</div>
      <div className="pxinput dateinput">
        <input type="datetime-local" className="p2" aria-label="when" value={when} onChange={(e) => setWhen(e.target.value)} />
      </div>
      <div className="hint">WHO PLAYED:</div>
      <div className="whoplayed">
        {players.map((p) => {
          const on = playedIds.includes(p.id)
          return (
            <button
              key={p.id}
              type="button"
              className={`pairp ${on ? 'on' : ''}`}
              aria-pressed={on}
              disabled={!on && playedIds.length === 4}
              onClick={() => togglePlayer(p.id)}
            >
              <Avatar player={p} />
              <span className="p2">{p.name}</span>
            </button>
          )
        })}
      </div>
      {pendingSets.map((s, i) => {
        const aWon = s.scoreA > s.scoreB
        return (
          <LoggedSet
            key={i}
            winners={teamNames(players, aWon ? s.teamA : s.teamB)}
            losers={teamNames(players, aWon ? s.teamB : s.teamA)}
            score={aWon ? `${s.scoreA}-${s.scoreB}` : `${s.scoreB}-${s.scoreA}`}
            onDelete={() => removeSet(i)}
          />
        )
      })}
      {playedIds.length === 4 && (
        <SetEntry
          key={`${pendingSets.length}-${playedIds.join()}`}
          players={players.filter((p) => playedIds.includes(p.id))}
          setNumber={pendingSets.length + 1}
          onSave={addSet}
        />
      )}
      <button className="shuf narrow" onClick={handleSaveNight} disabled={saving}>SAVE NIGHT TO HISTORY</button>
      <button className="shuf ghost" type="button" onClick={() => { reset(); setOpen(false) }}>CANCEL</button>
      <div className="note">{message}</div>
    </div>
  )
}
