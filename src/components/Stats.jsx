import Avatar from './Avatar.jsx'
import { playerName } from '../lib/nights.js'
import { hasPlayed, playerStats } from '../lib/stats.js'

const LAST_RESULTS = 8
// Below this many sets a record's blocks keep the same width, so a short
// record looks short.
const MIN_BLOCKS = 10
// Above this many, blocks get too narrow for gaps and turn into one bar.
const MAX_GAPS = 20

// The record with (or against) each player, one block per set, wins first.
function Records({ title, records, players, onSelect }) {
  const most = Math.max(MIN_BLOCKS, ...records.map((r) => r.wins + r.losses))
  const width = `${100 / most}%`
  return (
    <>
      <div className="q p2">{title}</div>
      {records.map((r) => (
        <button type="button" className="recrow" key={r.playerId} onClick={() => onSelect(r.playerId)}>
          <Avatar player={players.find((p) => p.id === r.playerId)} className="sm" />
          <span className="rname">{playerName(players, r.playerId)}</span>
          <span className={`blocks ${most > MAX_GAPS ? 'bar' : ''}`} aria-hidden="true">
            {Array.from({ length: r.wins + r.losses }, (_, i) => (
              <i key={i} className={i < r.wins ? 'won' : ''} style={{ width }} />
            ))}
          </span>
          <span className="rec p2">{r.wins}-{r.losses}</span>
        </button>
      ))}
    </>
  )
}

// One player's page: their record, latest results, and how they do with and
// against everyone else. The avatars on top switch between players.
export default function Stats({ sets, players, rankings, playerId, me, onSelect }) {
  const player = players.find((p) => p.id === playerId) ?? me
  if (!player) return null

  const stats = playerStats(sets, player.id)
  const ranked = rankings.filter(hasPlayed)
  const place = ranked.findIndex((r) => r.playerId === player.id)
  const people = { players, onSelect }

  return (
    <section>
      <h2 className="p2">{player.id === me?.id ? 'YOUR STATS' : 'PLAYER STATS'}</h2>
      <div className="statpick">
        {players.map((p) => (
          <button
            type="button"
            key={p.id}
            className={p.id === player.id ? 'on' : ''}
            aria-label={p.name}
            aria-pressed={p.id === player.id}
            onClick={() => onSelect(p.id)}
          >
            <Avatar player={p} />
          </button>
        ))}
      </div>
      <div className="box">
        <div className="stathead">
          <Avatar player={player} />
          <div>
            <div className="p2">{player.name}</div>
            <div className="sub">
              {place < 0 ? 'not played yet' : `#${place + 1} OF ${ranked.length} · RATING ${ranked[place].rating}`}
            </div>
          </div>
        </div>
        {stats.played > 0 && (
          <>
            <div className="tiles">
              <div><b className="p2">{stats.played}</b>PLAYED</div>
              <div><b className="p2">{stats.wins}-{stats.losses}</b>SETS</div>
              <div><b className="p2">{stats.gamesWon}-{stats.gamesLost}</b>GAMES</div>
            </div>
            <div className="q p2">LAST SETS</div>
            <div className="results">
              {stats.results.slice(-LAST_RESULTS).map((r, i) => (
                <span key={i} className={`p2 ${r === 'W' ? 'won' : ''}`}>{r}</span>
              ))}
            </div>
            <Records title="PLAYING WITH" records={stats.partners} {...people} />
            <Records title="PLAYING AGAINST" records={stats.opponents} {...people} />
          </>
        )}
      </div>
    </section>
  )
}
