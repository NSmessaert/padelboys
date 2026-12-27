import { useState } from 'react'
import Avatar from './Avatar.jsx'
import { FULL_SET_SCORES, STOPPED_SET_SCORES, lineUps } from '../lib/scores.js'

export function PairButton({ pair, on, disabled, onClick }) {
  return (
    <button type="button" className={`pair ${on ? 'on' : ''}`} aria-pressed={on} disabled={disabled} onClick={onClick}>
      {pair.map((p) => (
        <span className="pairp" key={p.id}>
          <Avatar player={p} />
          <span className="p2">{p.name}</span>
        </span>
      ))}
    </button>
  )
}

// The scores to choose from, as [winners' games, losers' games]. For a
// finished set the losers' games say it all, so those are the big number.
export function ScorePad({ scores, stopped = false, disabled = false, onScore }) {
  return (
    <div className={`scorepad ${stopped ? 'stopped' : ''}`}>
      {scores.map(([won, lost]) => (
        <button
          key={`${won}-${lost}`}
          type="button"
          aria-label={`${won}-${lost}`}
          disabled={disabled}
          onClick={() => onScore([won, lost])}
        >
          {stopped ? (
            <span className="p2">{won}-{lost}</span>
          ) : (
            <>
              <span className="p2">{lost}</span>
              <small>{won}-{lost}</small>
            </>
          )}
        </button>
      ))}
    </div>
  )
}

// One set in two taps: the pair that won (which also says who played with
// whom), then the score, which saves it. `players`: the four who played.
// `onSave` gets the set and returns whether that worked. The parent gives this
// a new key after every saved set, so the next one starts empty.
export default function SetEntry({ players, setNumber, onSave }) {
  const [picked, setPicked] = useState(null) // { row, side } of the winners
  const [stopped, setStopped] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const rows = lineUps(players)
  const teams = rows[picked?.row]
  const losers = teams?.[1 - picked.side]

  if (rows.length === 0) return <div className="note">scores need exactly 4 players</div>

  async function handleScore([won, lost]) {
    setSaving(true)
    setFailed(false)
    const ok = await onSave({
      teamA: teams[0].map((p) => p.id),
      teamB: teams[1].map((p) => p.id),
      scoreA: picked.side === 0 ? won : lost,
      scoreB: picked.side === 0 ? lost : won,
    })
    setSaving(false)
    if (!ok) setFailed(true)
  }

  return (
    <div className="setentry">
      <div className="q p2">SET {setNumber}: WHO WON?</div>
      {rows.map((row, r) => (
        <div className="vs" key={r}>
          <PairButton
            pair={row[0]}
            on={picked?.row === r && picked.side === 0}
            disabled={saving}
            onClick={() => setPicked({ row: r, side: 0 })}
          />
          <span className="p2">VS</span>
          <PairButton
            pair={row[1]}
            on={picked?.row === r && picked.side === 1}
            disabled={saving}
            onClick={() => setPicked({ row: r, side: 1 })}
          />
        </div>
      ))}

      {teams && (
        <>
          <div className="q p2">{stopped ? 'SCORE WHEN YOU STOPPED' : `${losers.map((p) => p.name).join(' + ')} GOT`}</div>
          <ScorePad
            scores={stopped ? STOPPED_SET_SCORES : FULL_SET_SCORES}
            stopped={stopped}
            disabled={saving}
            onScore={handleScore}
          />
          {stopped && <div className="note">level at the end? the winning point counts as a game: 4-4 becomes 5-4</div>}
          <button type="button" className="linkbtn" onClick={() => { setStopped(!stopped); setFailed(false) }}>
            {stopped ? 'the set was finished' : 'time ran out?'}
          </button>
        </>
      )}
      {failed && <div className="bookmsg">FAILED TO SAVE — TRY AGAIN</div>}
    </div>
  )
}

// A set that's been entered, winners first.
export function LoggedSet({ winners, losers, score, onDelete }) {
  return (
    <div className="loggedset">
      <span>
        <span className="w">{winners}</span> beat {losers}
      </span>
      <span className="sc">{score}</span>
      {onDelete && (
        <button type="button" className="xdel" aria-label="remove this set" onClick={onDelete}>X</button>
      )}
    </div>
  )
}
