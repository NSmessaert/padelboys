import PlayerChip from './PlayerChip.jsx'
import NightExtras from './NightExtras.jsx'
import ConfirmButton from './ConfirmButton.jsx'
import MoreMenu from './MoreMenu.jsx'
import PlannedGame from './PlannedGame.jsx'
import { bookingForNight } from '../lib/booking.js'
import { formatDay } from '../lib/dates.js'
import AdminHistory from './AdminHistory.jsx'
import {
  NIGHT_CAP,
  canManageNight,
  formatNightWhen,
  isFull,
  joinedPlayers,
  teamNames,
} from '../lib/nights.js'
import { downloadNightIcs } from '../lib/calendar.js'

function MatchLine({ set, players }) {
  const aWon = set.score_a > set.score_b
  return (
    <div className="match">
      <span>
        <span className={aWon ? 'w' : ''}>{teamNames(players, set.team_a)}</span> vs{' '}
        <span className={aWon ? '' : 'w'}>{teamNames(players, set.team_b)}</span>
      </span>
      <span className="sc">
        {set.score_a}-{set.score_b}
      </span>
    </div>
  )
}

function NightHistory({ night, players, isAdmin, onDeleteNight }) {
  return (
    <div className="night">
      <div className="nh">
        <span className="d p2">{formatDay(night.starts_at)}</span>
        <span className="c">{night.sets.length} SETS</span>
      </div>
      {night.sets.map((set) => (
        <MatchLine key={set.id} set={set} players={players} />
      ))}
      {isAdmin && (
        <div className="loggedset">
          <span>ADMIN</span>
          <ConfirmButton label="DELETE NIGHT" confirm="DELETE" onConfirm={() => onDeleteNight(night.id)} />
        </div>
      )}
    </div>
  )
}

function JoinButton({ night, me, onJoin, onLeave }) {
  const mine = night.playerIds.has(me.id)
  const full = isFull(night.playerIds.size)
  return (
    <button
      className={`joinbtn ${mine ? 'leave' : ''}`}
      disabled={!mine && full}
      onClick={() => (mine ? onLeave(night.id) : onJoin(night.id))}
    >
      {mine ? 'LEAVE' : full ? 'FULL' : 'JOIN'}
    </button>
  )
}

// A game with a booked court: who's playing, who brings what, the calendar.
function BookedCard({ night, players, me, booking, onJoin, onLeave, onDeleteNight, onToggleBringing, onCancelBooking }) {
  const joined = joinedPlayers(night, players)
  const canManage = canManageNight(night, me)
  const canCancel = me.can_book === true && booking?.status === 'booked'
  const actions = [
    ...(canCancel ? [{ label: 'CANCEL COURT', confirm: 'CANCEL', onClick: () => onCancelBooking(booking.id) }] : []),
    ...(canManage ? [{ label: 'DELETE GAME', confirm: 'DELETE', onClick: () => onDeleteNight(night.id) }] : []),
  ]
  const court = booking?.status === 'booked' ? booking.court : null

  return (
    <div className="game booked">
      <div className="when">
        <span className="d p2">{formatNightWhen(night.starts_at, night.ends_at)}</span>
        <span className="courtb p2">{court ? `COURT ${court}` : 'BOOKED'}</span>
      </div>
      <div className="avs">
        {joined.map((p) => (
          <PlayerChip key={p.id} player={p} />
        ))}
        <span className="c p2 count">{joined.length}/{NIGHT_CAP}</span>
      </div>
      {booking?.status === 'cancel_requested' && <div className="note">★ CANCELLING THE COURT…</div>}
      <NightExtras night={night} players={players} me={me} onToggleBringing={onToggleBringing} />
      <div className="btnrow">
        <JoinButton night={night} me={me} onJoin={onJoin} onLeave={onLeave} />
        <button type="button" className="calbtn" onClick={() => downloadNightIcs(night, joined.map((p) => p.name))}>
          +CAL
        </button>
        <MoreMenu actions={actions} />
      </div>
    </div>
  )
}

// `booked`: the games with a court. `planned`: [{ id, nights }], the games
// without one yet, each with one or more possible times.
export default function Matches({ booked, planned, history, players, me, isAdmin, bookings = [], availability = null, justPlannedId = null, onJoin, onLeave, onDeleteNight, onAddHistory, onEditTime, onToggleBringing, onBook, onCancelBooking }) {
  if (!me) return null

  const shared = { players, me, onJoin, onLeave, onDeleteNight, onCancelBooking }

  return (
    <>
      <section>
        <h2 className="p2">BOOKED</h2>
        {booked.length === 0 ? (
          <div className="note">no courts booked yet</div>
        ) : (
          booked.map((night) => (
            <BookedCard
              key={night.id}
              night={night}
              booking={bookingForNight(bookings, night.id)}
              onToggleBringing={onToggleBringing}
              {...shared}
            />
          ))
        )}
      </section>

      <section>
        <h2 className="p2">PROPOSED</h2>
        {planned.length === 0 ? (
          <div className="note">nothing proposed yet: tap + to plan a game</div>
        ) : (
          planned.map((game) => (
            <PlannedGame
              key={game.id}
              game={game}
              justPlanned={game.id === justPlannedId}
              bookings={bookings}
              availability={availability}
              onEditTime={onEditTime}
              onBook={onBook}
              {...shared}
            />
          ))
        )}
      </section>

      <section>
        <h2 className="p2">HISTORY</h2>
        {isAdmin && <AdminHistory players={players} onAddHistory={onAddHistory} />}
        {history.length === 0 ? (
          <div className="note">no games played yet</div>
        ) : (
          history.map((night) => (
            <NightHistory key={night.id} night={night} players={players} isAdmin={isAdmin} onDeleteNight={onDeleteNight} />
          ))
        )}
      </section>
    </>
  )
}

