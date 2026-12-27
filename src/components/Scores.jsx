import { useState } from 'react'
import ConfirmButton from './ConfirmButton.jsx'
import PlayerChip from './PlayerChip.jsx'
import SetEntry, { LoggedSet } from './SetEntry.jsx'
import { canDeleteSet, canManageNight, canScoreNight, formatNightWhen, joinedPlayers, teamNames } from '../lib/nights.js'

// Not night.sets.length: deleting a non-last set must not reissue an
// already-used set_index, which would collide with the unique constraint.
function nextSetIndex(sets) {
  return sets.length ? Math.max(...sets.map((s) => s.set_index)) + 1 : 0
}

function Wizard({ night, players, allNights, isAdmin, onLogSet, onDeleteSet, onFinishNight, onClose }) {
  const deletable = isAdmin || canDeleteSet(night.id, allNights)

  async function handleFinish() {
    await onFinishNight(night.id)
    onClose()
  }

  return (
    <div className="box scoring">
      <div className="when">
        <span className="d p2">{formatNightWhen(night.starts_at, night.ends_at)}</span>
      </div>
      {night.sets.map((s) => {
        const aWon = s.score_a > s.score_b
        return (
          <LoggedSet
            key={s.id}
            winners={teamNames(players, aWon ? s.team_a : s.team_b)}
            losers={teamNames(players, aWon ? s.team_b : s.team_a)}
            score={aWon ? `${s.score_a}-${s.score_b}` : `${s.score_b}-${s.score_a}`}
            onDelete={deletable ? () => onDeleteSet(night.id, s.id) : null}
          />
        )
      })}
      <SetEntry
        key={night.sets.length}
        players={joinedPlayers(night, players)}
        setNumber={night.sets.length + 1}
        onSave={(set) => onLogSet(night.id, nextSetIndex(night.sets), set.teamA, set.teamB, set.scoreA, set.scoreB)}
      />
      <div className="wizrow">
        <button className="shuf ghost" onClick={onClose}>CLOSE</button>
        {night.sets.length > 0 && (
          <ConfirmButton className="shuf ghost" label="FINISH NIGHT" confirm="FINISH" onConfirm={handleFinish} />
        )}
      </div>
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
