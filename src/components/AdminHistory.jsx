import { useState } from 'react'
import SetEntry, { useSetEntry } from './SetEntry.jsx'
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
  const entry = useSetEntry()
  const [pendingSets, setPendingSets] = useState([])
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  function reset() {
    setPendingSets([])
    entry.reset()
    setMessage('')
    setWhen(nowForInput())
  }

  function addSet() {
    const problem = entry.problem()
    if (problem) {
      setMessage(problem)
      return
    }
    const { teamA, teamB, score } = entry
    setPendingSets((prev) => [...prev, { teamA, teamB, scoreA: score[0], scoreB: score[1] }])
    entry.clearScore()
    setMessage('')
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
      <input
        type="datetime-local"
        className="pxinput p2"
        value={when}
        onChange={(e) => setWhen(e.target.value)}
      />
      {pendingSets.length > 0 && (
        <div>
          {pendingSets.map((s, i) => (
            <div className="loggedset" key={i}>
              <span>
                {teamNames(players, s.teamA)} vs {teamNames(players, s.teamB)}
              </span>
              <span className="sc">{s.scoreA}-{s.scoreB}</span>
              <button type="button" className="xdel" onClick={() => removeSet(i)}>X</button>
            </div>
          ))}
        </div>
      )}
      <SetEntry entry={entry} players={players} />
      <button className="shuf ghost" type="button" onClick={addSet}>+ ADD SET</button>
      <button className="shuf narrow" onClick={handleSaveNight} disabled={saving}>SAVE NIGHT TO HISTORY</button>
      <button className="shuf ghost" type="button" onClick={() => { reset(); setOpen(false) }}>CANCEL</button>
      <div className="note">{message}</div>
    </div>
  )
}
