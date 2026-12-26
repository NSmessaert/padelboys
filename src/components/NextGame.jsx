import PlayerChip from './PlayerChip.jsx'
import NightExtras from './NightExtras.jsx'
import {
  NIGHT_CAP,
  formatNightWhen,
  isFull,
  isReady,
  joinedPlayers,
  playersNeeded,
} from '../lib/nights.js'

export default function NextGame({ night, court = null, players }) {
  const joined = joinedPlayers(night, players)
  const full = isFull(joined.length)
  const ready = isReady(joined.length)

  return (
    <section>
      <h2 className="p2">NEXT GAME</h2>
      <div className="box">
        <div className="when">
          <span className="d p2">{formatNightWhen(night.starts_at, night.ends_at)}</span>
          {court && <span className="courtb p2">COURT {court}</span>}
          {full ? (
            <span className="fullb p2">FULL {NIGHT_CAP}/{NIGHT_CAP}</span>
          ) : (
            <span className="c p2">{joined.length}/{NIGHT_CAP}</span>
          )}
        </div>
        <div className="presence">
          <div className="presplayers">
            {joined.map((p) => (
              <PlayerChip key={p.id} player={p} framed />
            ))}
          </div>
          <NightExtras night={night} players={players} readOnly />
        </div>
        {!ready && (
          <div className="note">
            NEED <b>{playersNeeded(joined.length)} MORE</b> — join via matches tab
          </div>
        )}
      </div>
    </section>
  )
}
