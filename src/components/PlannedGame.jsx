import { useEffect, useRef, useState } from 'react'
import ConfirmButton from './ConfirmButton.jsx'
import CourtBooking from './CourtBooking.jsx'
import MoreMenu from './MoreMenu.jsx'
import PlayerChip from './PlayerChip.jsx'
import SlotPicker, { pickedSlot } from './SlotPicker.jsx'
import { bookAction, bookingForNight, dayCells, hasLiveBooking, minutesBetween, slotFreeCourts } from '../lib/booking.js'
import { dateKey, formatDay, formatTimeRange, formatWeeksAway, startOfDay, timeKey } from '../lib/dates.js'
import {
  NIGHT_CAP,
  canManageNight,
  formatMovedFrom,
  formatNightWhen,
  isFull,
  joinedPlayers,
  playerName,
} from '../lib/nights.js'
import { leadingTime } from '../lib/votes.js'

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

// One possible time: tap it when you can make it, tap again when you can't.
// Faded when it has no court left. Leaving a time that already has a court
// request withdraws that request, so that needs a second tap.
export function TimeButton({ time, me, onJoin, onLeave }) {
  const { night, taken, live } = time
  const mine = night.playerIds.has(me.id)
  const count = night.playerIds.size
  const label = (
    <>
      {formatTimeRange(night.starts_at, night.ends_at)}
      <span className="pips" aria-label={`${count} of ${NIGHT_CAP} players`}>
        {Array.from({ length: NIGHT_CAP }, (_, i) => (
          <i key={i} className={i < count ? 'on' : ''} />
        ))}
      </span>
    </>
  )
  const className = `timebtn ${mine ? 'yes' : ''} ${taken ? 'taken' : ''}`

  if (mine && live) {
    return <ConfirmButton className={className} label={label} confirm="LEAVE" onConfirm={() => onLeave(night.id)} />
  }
  return (
    <button
      type="button"
      className={className}
      aria-pressed={mine}
      disabled={!mine && (taken || isFull(count))}
      onClick={() => (mine ? onLeave(night.id) : onJoin(night.id))}
    >
      {label}
    </button>
  )
}

// A game without a court yet, with one or more possible times (each time is a
// night). The first time with 4 players gets its court booked. `justPlanned`:
// you planned it a moment ago, so scroll to it and say so.
export default function PlannedGame({ game, justPlanned, bookings, availability, players, me, onJoin, onLeave, onDeleteNight, onEditTime, onBook, onCancelBooking }) {
  const card = useRef(null)
  const [panel, setPanel] = useState(null) // 'who', 'book' or 'edit', opened from the ... menu
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (justPlanned) card.current?.scrollIntoView({ block: 'center' })
  }, [justPlanned])

  const times = game.nights.map((night) => {
    const booking = bookingForNight(bookings, night.id)
    const live = hasLiveBooking(booking)
    return { night, booking, live, taken: !live && slotFreeCourts(night.starts_at, night.ends_at, availability) === 0 }
  })
  const days = [...new Set(times.map((t) => dateKey(t.night.starts_at)))].map((key) =>
    times.filter((t) => dateKey(t.night.starts_at) === key),
  )
  const weeks = formatWeeksAway(times.map((t) => t.night.starts_at))
  const lead = leadingTime(times)
  const leadPlayers = joinedPlayers(lead.night, players)
  const needed = NIGHT_CAP - leadPlayers.length
  const several = times.length > 1
  const movedFrom = several ? null : formatMovedFrom(lead.night)

  const canBook = me.can_book === true
  const bookable = times.filter((t) => !t.taken && ['book', 'early'].includes(bookAction(t.night, t.booking)))

  async function run(fn) {
    setPanel(null)
    setBusy(true)
    setError('')
    const result = await fn()
    if (result !== true) setError(result || 'SOMETHING WENT WRONG')
    setBusy(false)
  }
  const book = (night) => run(() => onBook(night.id))

  const actions = []
  if (several) actions.push({ label: 'WHO CAN WHEN', onClick: () => setPanel('who') })
  // CourtBooking has its own button once the time is full or a booking failed.
  const bookInFoot = bookAction(lead.night, lead.booking) === 'book' || lead.booking?.status === 'failed'
  if (canBook && bookable.length > 0 && (several || !bookInFoot)) {
    actions.push(
      several
        ? { label: 'BOOK NOW', onClick: () => setPanel('book') }
        : { label: 'BOOK NOW', confirm: 'BOOK', onClick: () => book(lead.night) },
    )
  }
  if (canManageNight(lead.night, me)) {
    if (!lead.night.vote_id && !lead.live) actions.push({ label: 'EDIT TIME', onClick: () => setPanel('edit') })
    actions.push({ label: 'DELETE GAME', confirm: 'DELETE', onClick: () => onDeleteNight(lead.night.id) })
  }

  return (
    <div className="game planned" ref={card}>
      {justPlanned && <div className="justplanned">★ PROPOSED — THE BOYS GOT A PUSH!</div>}
      <div className="when">
        <span className="d p2">
          {lead.night.created_by ? `${playerName(players, lead.night.created_by)} WANTS TO PLAY` : 'WHO WANTS TO PLAY?'}
        </span>
        {weeks && <span className="weeks p2">{weeks}</span>}
      </div>
      {!lead.live && (
        <div className="hint">
          tap when you can{times.some((t) => t.taken) && ' · faded: no court left'}
        </div>
      )}

      {days.map((sameDay) => (
        <div className="dayrow" key={dateKey(sameDay[0].night.starts_at)}>
          <span className="p2">{formatDay(sameDay[0].night.starts_at).replace(' ', '\n')}</span>
          <div className="times">
            {sameDay.map((t) => (
              <TimeButton key={t.night.id} time={t} me={me} onJoin={onJoin} onLeave={onLeave} />
            ))}
          </div>
        </div>
      ))}
      {movedFrom && <div className="movedtag p2">WAS {movedFrom}</div>}

      <div className="lead">
        <div>
          <b>{formatDay(lead.night.starts_at)}, {timeKey(lead.night.starts_at)}</b>{' '}
          {needed > 0 ? `needs ${needed} more` : `has ${NIGHT_CAP} players`}
        </div>
        <div className="avs">
          {leadPlayers.map((p) => (
            <PlayerChip key={p.id} player={p} />
          ))}
        </div>
      </div>

      {(panel === 'who' || panel === 'book') && (
        <div className="whowhen">
          {(panel === 'book' ? bookable : times).map(({ night }) => (
            <div className="loggedset" key={night.id}>
              <span>
                <span className="p2">{formatNightWhen(night.starts_at, night.ends_at)}</span>
                {joinedPlayers(night, players).map((p) => p.name).join(', ') || 'nobody yet'}
              </span>
              {panel === 'book' && (
                <button type="button" className="joinbtn" onClick={() => book(night)}>BOOK</button>
              )}
            </div>
          ))}
          <button type="button" className="calbtn" onClick={() => setPanel(null)}>CLOSE</button>
        </div>
      )}

      {panel === 'edit' ? (
        <EditTime night={lead.night} availability={availability} onEditTime={onEditTime} onClose={() => setPanel(null)} />
      ) : (
        <div className="foot">
          <CourtBooking
            night={lead.night}
            booking={lead.booking}
            taken={lead.taken}
            canBook={canBook}
            busy={busy}
            error={error}
            onBook={() => book(lead.night)}
            onCancel={() => run(() => onCancelBooking(lead.booking.id))}
          />
          <MoreMenu actions={actions} />
        </div>
      )}
    </div>
  )
}
