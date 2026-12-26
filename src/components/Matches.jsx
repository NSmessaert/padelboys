import { useEffect, useRef, useState } from 'react'
import PlayerChip from './PlayerChip.jsx'
import NightExtras from './NightExtras.jsx'
import ConfirmButton from './ConfirmButton.jsx'
import CourtBooking from './CourtBooking.jsx'
import SlotPicker, { GameStrip, pickedSlot } from './SlotPicker.jsx'
import { bookingForNight, dayCells, hasLiveBooking, isBookedNight, minutesBetween, slotFreeCourts } from '../lib/booking.js'
import { formatDay, startOfDay, timeKey } from '../lib/dates.js'
import AdminHistory from './AdminHistory.jsx'
import {
  NIGHT_CAP,
  canManageNight,
  formatMovedFrom,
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

// Edit a planned game's time on the same strip as the plan form; the day
// stays the same.
function EditTime({ night, availability, onEditTime, onClose }) {
  const day = startOfDay(night.starts_at)
  const cells = dayCells(day)
  const [start, setStart] = useState(() => Math.max(0, cells.findIndex((c) => timeKey(c) === timeKey(night.starts_at))))
  const [minutes, setMinutes] = useState(() => minutesBetween(night.starts_at, night.ends_at))
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    const { startsAt, endsAt } = pickedSlot(day, start, minutes)
    setSaving(true)
    const ok = await onEditTime(night.id, startsAt, endsAt)
    setSaving(false)
    if (!ok) {
      setMessage('FAILED TO SAVE — TRY AGAIN')
      return
    }
    onClose()
  }

  return (
    <div className="editslot">
      <SlotPicker
        day={day}
        availability={availability}
        startIndex={start}
        minutes={minutes}
        onStart={setStart}
        onMinutes={setMinutes}
      />
      <div className="btnrow">
        <button className="joinbtn" type="button" onClick={handleSave} disabled={saving}>SAVE TIME</button>
        <button className="calbtn" type="button" onClick={onClose}>CANCEL</button>
      </div>
      <div className="note">{message}</div>
    </div>
  )
}

// The ... menu: a row of rarely used actions that opens under the card.
// Actions with `confirm` need a second tap ("SURE? ...") before they run.
function MoreMenu({ actions }) {
  const [open, setOpen] = useState(false)
  if (actions.length === 0) return null

  function run(action) {
    setOpen(false)
    action.onClick()
  }

  return (
    <>
      {open && (
        <div className="morerow">
          {actions.map((a) =>
            a.confirm ? (
              <ConfirmButton key={a.label} label={a.label} confirm={a.confirm} onConfirm={() => run(a)} />
            ) : (
              <button key={a.label} type="button" className="xdel" onClick={() => run(a)}>
                {a.label}
              </button>
            ),
          )}
        </div>
      )}
      <button type="button" className={`calbtn more ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'X' : '...'}
      </button>
    </>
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

// A planned game whose court isn't booked yet: just enough to rally the
// players and get it booked. `justPlanned`: you planned it a moment ago, so
// scroll to it and say so.
function PlannedRow({ night, justPlanned, players, me, booking, availability, onJoin, onLeave, onDeleteNight, onEditTime, onBook, onCancelBooking }) {
  const joined = joinedPlayers(night, players)
  const canManage = canManageNight(night, me)
  const [editing, setEditing] = useState(false)
  const locked = hasLiveBooking(booking)
  const card = useRef(null)
  const movedFrom = formatMovedFrom(night)
  const slotFree = slotFreeCourts(night.starts_at, night.ends_at, availability)
  const actions = canManage
    ? [
        ...(locked ? [] : [{ label: 'EDIT TIME', onClick: () => setEditing(true) }]),
        { label: 'DELETE GAME', confirm: 'DELETE', onClick: () => onDeleteNight(night.id) },
      ]
    : []

  useEffect(() => {
    if (justPlanned) card.current?.scrollIntoView({ block: 'center' })
  }, [justPlanned])

  return (
    <div className="game planned" ref={card}>
      {justPlanned && <div className="justplanned">★ PLANNED — THE BOYS GOT A PUSH!</div>}
      <div className="when">
        <span className="d p2">{formatNightWhen(night.starts_at, night.ends_at)}</span>
        <span className="c p2">{joined.length}/{NIGHT_CAP}</span>
      </div>
      {movedFrom && <div className="movedtag p2">WAS {movedFrom}</div>}
      {!editing && <GameStrip startsAt={night.starts_at} endsAt={night.ends_at} availability={availability} />}
      {!editing && !locked && slotFree === 0 && (
        <div className="slotwarn p2">✕ NO COURT FREE THE WHOLE TIME</div>
      )}
      <div className="avs">
        {joined.map((p) => (
          <PlayerChip key={p.id} player={p} />
        ))}
      </div>
      <CourtBooking
        night={night}
        booking={booking}
        me={me}
        availability={availability}
        onBook={onBook}
        onCancelBooking={onCancelBooking}
      />
      {editing ? (
        <EditTime night={night} availability={availability} onEditTime={onEditTime} onClose={() => setEditing(false)} />
      ) : (
        <div className="btnrow">
          <JoinButton night={night} me={me} onJoin={onJoin} onLeave={onLeave} />
          <MoreMenu actions={actions} />
        </div>
      )}
    </div>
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

export default function Matches({ nights, history, players, me, isAdmin, bookings = [], availability = null, plannedNightId = null, onJoin, onLeave, onDeleteNight, onAddHistory, onEditTime, onToggleBringing, onBook, onCancelBooking }) {
  if (!me) return null

  const withBooking = nights.map((night) => ({ night, booking: bookingForNight(bookings, night.id) }))
  const booked = withBooking.filter(({ night, booking }) => isBookedNight(night, booking))
  const planned = withBooking.filter(({ night, booking }) => !isBookedNight(night, booking))
  const shared = { players, me, availability, onJoin, onLeave, onDeleteNight, onEditTime, onToggleBringing, onBook, onCancelBooking }

  return (
    <>
      <section>
        <h2 className="p2">BOOKED</h2>
        {booked.length === 0 ? (
          <div className="note">no courts booked yet</div>
        ) : (
          booked.map(({ night, booking }) => <BookedCard key={night.id} night={night} booking={booking} {...shared} />)
        )}
      </section>

      <section>
        <h2 className="p2">PLANNED</h2>
        {planned.length === 0 ? (
          <div className="note">nothing planned yet: tap + to plan a game</div>
        ) : (
          planned.map(({ night, booking }) => (
            <PlannedRow key={night.id} night={night} justPlanned={night.id === plannedNightId} booking={booking} {...shared} />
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

