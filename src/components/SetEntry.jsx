import { useState } from 'react'
import Avatar from './Avatar.jsx'
import { isValidScore } from '../lib/schedule.js'

// Tapping a third player drops the one picked first; players on the other
// team can't be picked.
function toggle(picked, other, id) {
  if (other.includes(id)) return picked
  if (picked.includes(id)) return picked.filter((p) => p !== id)
  return [...picked, id].slice(-2)
}

// The teams and score of one set while it's being entered. Used by the score
// wizard and by the admin's past games.
export function useSetEntry() {
  const [teamA, setTeamA] = useState([])
  const [teamB, setTeamB] = useState([])
  const [score, setScore] = useState([0, 0])

  return {
    teamA,
    teamB,
    score,
    toggleA: (id) => setTeamA((t) => toggle(t, teamB, id)),
    toggleB: (id) => setTeamB((t) => toggle(t, teamA, id)),
    step: (team, delta) =>
      setScore((prev) => prev.map((s, i) => (i === team ? Math.min(7, Math.max(0, s + delta)) : s))),
    clearScore: () => setScore([0, 0]),
    reset: (a = [], b = []) => {
      setTeamA(a)
      setTeamB(b)
      setScore([0, 0])
    },
    // What still stops this set from being saved, or null.
    problem: () => {
      if (teamA.length !== 2 || teamB.length !== 2) return 'PICK 2 PLAYERS PER TEAM!'
      if (!isValidScore(score[0], score[1])) return 'A SET HAS A WINNER!'
      return null
    },
  }
}

function TeamPicker({ label, players, picked, other, onToggle }) {
  return (
    <>
      <div className="hint">{label}:</div>
      <div className="pickrow">
        {players.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`pk ${picked.includes(p.id) ? 'sel' : ''}`}
            style={other.includes(p.id) ? { opacity: 0.22 } : undefined}
            aria-label={p.name}
            onClick={() => onToggle(p.id)}
          >
            <Avatar player={p} className="sm" />
          </button>
        ))}
      </div>
    </>
  )
}

function Stepper({ value, onStep }) {
  return (
    <span className="step">
      <button type="button" onClick={() => onStep(-1)}>-</button>
      <span className="val">{value}</span>
      <button type="button" onClick={() => onStep(1)}>+</button>
    </span>
  )
}

// `children` goes between the teams and the score.
export default function SetEntry({ entry, players, children }) {
  return (
    <>
      <TeamPicker label="TEAM A" players={players} picked={entry.teamA} other={entry.teamB} onToggle={entry.toggleA} />
      <TeamPicker label="TEAM B" players={players} picked={entry.teamB} other={entry.teamA} onToggle={entry.toggleB} />
      {children}
      <div className="hint" style={{ marginTop: '10px' }}>SET SCORE:</div>
      <div className="setrow">
        <span className="setlbl p2">SCORE</span>
        <Stepper value={entry.score[0]} onStep={(delta) => entry.step(0, delta)} />
        <span className="setdash p2">-</span>
        <Stepper value={entry.score[1]} onStep={(delta) => entry.step(1, delta)} />
      </div>
    </>
  )
}
