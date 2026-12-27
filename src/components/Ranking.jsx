import Avatar from './Avatar.jsx'
import { playerName } from '../lib/nights.js'
import { hasPlayed } from '../lib/stats.js'

// What the player's latest game did to their rating.
function Delta({ points }) {
  if (points === 0) return null
  return <span className={`rdelta p2 ${points > 0 ? 'up' : 'down'}`}>{points > 0 ? `+${points}` : points}</span>
}

// Tapping a player opens their stats.
export default function Ranking({ rankings, players, onOpenPlayer }) {
  return (
    <section>
      <h2 className="p2">RANKING</h2>
      <div className="box">
        {rankings.map((r, i) => {
          const played = hasPlayed(r)
          return (
            <button type="button" className={`rrow ${played ? '' : 'new'}`} key={r.playerId} onClick={() => onOpenPlayer(r.playerId)}>
              <span className="rpos p2">{played ? i + 1 : '-'}</span>
              <Avatar player={players.find((p) => p.id === r.playerId)} className="sm" />
              <span className="rname">{playerName(players, r.playerId)}</span>
              {played ? (
                <>
                  <Delta points={r.delta} />
                  <span className="rwl">{r.wins}-{r.losses}</span>
                  <span className="relo p2">{r.rating}</span>
                </>
              ) : (
                <span className="rwl">not played yet</span>
              )}
            </button>
          )
        })}
      </div>
    </section>
  )
}
