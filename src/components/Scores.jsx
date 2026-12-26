import { useEffect, useState } from 'react'
import ConfirmButton from './ConfirmButton.jsx'
import PlayerChip from './PlayerChip.jsx'
import SetEntry, { useSetEntry } from './SetEntry.jsx'
import { canDeleteSet, canManageNight, canScoreNight, formatNightWhen, joinedPlayers, teamNames } from '../lib/nights.js'

// Not night.sets.length: deleting a non-last set must not reissue an
// already-used set_index, which would collide with the unique constraint.
function nextSetIndex(sets) {
  return sets.length ? Math.max(...sets.map((s) => s.set_index)) + 1 : 0
}

function Wizard({ night, players, allNights, isAdmin, onLogSet, onDeleteSet, onFinishNight, onClose }) {
  const roster = joinedPlayers(night, players)
  const entry = useSetEntry()
  const [message, setMessage] = useState('')
  const deletable = isAdmin || canDeleteSet(night.id, allNights)

  useEffect(() => {
    entry.reset()
    // start empty again whenever a set is saved/deleted (night.sets.length changes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [night.id, night.sets.length])

  async function handleSave() {
    const problem = entry.problem()
    if (problem) {
      setMessage(problem)
      return
    }
    const ok = await onLogSet(night.id, nextSetIndex(night.sets), entry.teamA, entry.teamB, entry.score[0], entry.score[1])
    if (!ok) {
      setMessage('FAILED TO SAVE — TRY AGAIN')
      return
    }
    setMessage('★ SET SAVED — NEXT ONE')
    setTimeout(() => setMessage(''), 1600)
  }

  async function handleFinish() {
    await onFinishNight(night.id)
    onClose()
  }

  return (
    <div className="box scoring">
      <div className="when">
        <span className="d p2">{formatNightWhen(night.starts_at, night.ends_at)}</span>
        <span className="setchip">SET {night.sets.length + 1}</span>
      </div>
      <div>
        {night.sets.map((s) => (
          <div className="loggedset" key={s.id}>
            <span>
              {teamNames(players, s.team_a)} vs {teamNames(players, s.team_b)}
            </span>
            <span className="sc">{s.score_a}-{s.score_b}</span>
            {deletable && (
              <button type="button" className="xdel" onClick={() => onDeleteSet(night.id, s.id)}>
                X
              </button>
            )}
          </div>
        ))}
      </div>
      <SetEntry entry={entry} players={roster} />
      <button className="shuf" onClick={handleSave}>SAVE SET</button>
      <div className="wizrow">
        <button className="shuf ghost" onClick={onClose}>CLOSE</button>
        {night.sets.length === 0 ? (
          <button className="shuf ghost" onClick={() => setMessage('LOG AT LEAST 1 SET FIRST!')}>FINISH NIGHT</button>
        ) : (
          <ConfirmButton className="shuf ghost" label="FINISH NIGHT" confirm="FINISH" onConfirm={handleFinish} />
        )}
      </div>
      <div id="logMsg">{message}</div>
    </div>
  )
}

// The games that have started and still need their scores, at the top of the
// matches tab. Only shows up when there are any.
export default function Scores({ nights, allNights, players, me, isAdmin, onLogSet, onDeleteSet, onFinishNight, onDeleteNight }) {
  const [openNightId, setOpenNightId] = useState(null)
  if (nights.length === 0) return null

  return (
    <section>
      <h2 className="p2">HOW DID IT GO?</h2>
      {nights.map((night) =>
        night.id === openNightId && canScoreNight(night, me) ? (
          <Wizard
            key={night.id}
            night={night}
            players={players}
            allNights={allNights}
            isAdmin={isAdmin}
            onLogSet={onLogSet}
            onDeleteSet={onDeleteSet}
            onFinishNight={onFinishNight}
            onClose={() => setOpenNightId(null)}
          />
        ) : (
          <div className="game" key={night.id}>
            <div className="when">
              <span className="d p2">{formatNightWhen(night.starts_at, night.ends_at)}</span>
              <span className="c p2">{night.sets.length} {night.sets.length === 1 ? 'SET' : 'SETS'} IN</span>
            </div>
            <div className="avs">
              {joinedPlayers(night, players).map((p) => (
                <PlayerChip key={p.id} player={p} />
              ))}
            </div>
            {canScoreNight(night, me) && (
              <button className="joinbtn" onClick={() => setOpenNightId(night.id)}>
                LOG SCORES
              </button>
            )}
            {canManageNight(night, me) && (
              <div className="loggedset">
                <span>{night.created_by === me?.id ? 'YOUR GAME' : 'ADMIN'}</span>
                <ConfirmButton label="DELETE GAME" confirm="DELETE" onConfirm={() => onDeleteNight(night.id)} />
              </div>
            )}
          </div>
        ),
      )}
    </section>
  )
}
