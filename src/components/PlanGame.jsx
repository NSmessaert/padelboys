import { useEffect, useMemo, useState } from 'react'
import SlotPicker, { pickedSlot } from './SlotPicker.jsx'
import {
  bookingForNight,
  calendarWeeks,
  dayCells,
  defaultStart,
  freeCourts,
  freeStarts,
  isBookableYet,
  isBookedNight,
  isFullyBooked,
  sameTimeStart,
  snapshotAge,
} from '../lib/booking.js'
import { addMinutes, dateKey, formatDay, startOfDay, timeKey } from '../lib/dates.js'
import { formatNightWhen } from '../lib/nights.js'
import { MAX_VOTE_TIMES } from '../lib/votes.js'

const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

// The day a new plan should open on: today while it still has an evening
// left, otherwise tomorrow.
function firstPlannableDay(now) {
  const today = startOfDay(now)
  const cells = dayCells(today)
  if (cells.length && addMinutes(cells[cells.length - 1], 30) > addMinutes(now, 60)) return today
  const tomorrow = new Date(today)
  tomorrow.setDate(today.getDate() + 1)
  return tomorrow
}

export function AddTimeButton({ label = '+ ADD ANOTHER TIME', disabled = false, onClick }) {
  return (
    <button type="button" className="shuf ghost addtime" disabled={disabled} onClick={onClick}>
      {label}
    </button>
  )
}

// The possible times added so far.
export function PickedTimes({ times, onRemove }) {
  if (times.length === 0) return null
  return (
    <div className="picked">
      {times.map((t) => (
        <div className="loggedset" key={`${+t.startsAt}-${+t.endsAt}`}>
          <span className="p2">{formatNightWhen(t.startsAt, t.endsAt)}</span>
          <button type="button" className="xdel" aria-label="remove this time" onClick={() => onRemove(t)}>X</button>
        </div>
      ))}
    </div>
  )
}

// Plan a game: pick a day in the calendar, tap a start time on the strip of
// free courts, pick a length, plan. With several times added, the group chooses
// which ones they can make. The parent shows the new game once it's planned.
export default function PlanGame({ nights, bookings, availability, onPlan }) {
  const now = new Date()
  const today = startOfDay(now)
  const weeks = useMemo(() => calendarWeeks(now), [dateKey(now)])
  const [day, setDay] = useState(() => firstPlannableDay(now))
  const [minutes, setMinutes] = useState(120)
  const [start, setStart] = useState(null)
  // The possible times added so far; empty while planning just the picked one.
  const [times, setTimes] = useState([])
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  const { startsAt, endsAt } = pickedSlot(day, start, minutes)
  const bookable = isBookableYet(day, now)

  // A bookable day (or a new snapshot for it) picks the first free start. A new
  // length keeps the start when it still fits.
  useEffect(() => {
    if (bookable) setStart(defaultStart(freeStarts(availability, day, minutes), dayCells(day).length, minutes))
  }, [dateKey(day), availability?.updated_at])

  // Nothing is known yet about a day that can't be booked, so it keeps the time
  // that was picked: handy for proposing the same time on several days.
  function pickDay(d) {
    if (!isBookableYet(d, now)) setStart(sameTimeStart(dayCells(d), timeKey(startsAt)))
    setDay(d)
  }

  const age = snapshotAge(availability?.updated_at, now)

  const nightsByDay = new Map()
  for (const n of nights) {
    const key = dateKey(n.starts_at)
    const entry = nightsByDay.get(key) ?? { planned: false, booked: false }
    if (isBookedNight(n, bookingForNight(bookings, n.id))) entry.booked = true
    else entry.planned = true
    nightsByDay.set(key, entry)
  }

  const alreadyAdded = times.some((t) => +t.startsAt === +startsAt && +t.endsAt === +endsAt)

  let addLabel
  if (times.length >= MAX_VOTE_TIMES) addLabel = `${MAX_VOTE_TIMES} TIMES IS THE MAX`
  else if (alreadyAdded) addLabel = 'NOW PICK ANOTHER TIME'
  else if (times.length > 0) addLabel = `+ ADD ${formatNightWhen(startsAt, endsAt)}`

  function handleAdd() {
    if (startsAt <= now) {
      setMessage('★ THAT TIME HAS ALREADY PASSED')
      return
    }
    setMessage('')
    setTimes([...times, { startsAt, endsAt }].sort((a, b) => a.startsAt - b.startsAt))
  }

  function handleRemove(time) {
    setMessage('')
    setTimes(times.filter((t) => t !== time))
  }

  async function handlePlan() {
    const chosen = times.length > 0 ? times : [{ startsAt, endsAt }]
    if (chosen.some((t) => t.startsAt <= now)) {
      setMessage(times.length > 1 ? '★ ONE OF THOSE TIMES HAS ALREADY PASSED' : '★ THAT TIME HAS ALREADY PASSED')
      return
    }
    setSaving(true)
    const ok = await onPlan(chosen)
    setSaving(false)
    if (ok) setTimes([])
    setMessage(ok ? '' : 'FAILED TO PLAN — TRY AGAIN')
  }

  return (
    <section>
      <h2 className="p2">PLAN A GAME</h2>
      <div className="box">
        <div className="cal">
          {WEEKDAYS.map((w) => (
            <span key={w} className="calhead">{w}</span>
          ))}
          {weeks.flat().map((d) => {
            const isPast = d < today
            const isToday = d.getTime() === today.getTime()
            const later = !isBookableYet(d, now)
            const full = !later && !isPast && isFullyBooked(freeCourts(availability, d))
            const marks = nightsByDay.get(dateKey(d))
            const classes = [
              d.getTime() === day.getTime() ? 'on' : '',
              isPast ? 'past' : '',
              isToday ? 'today' : '',
              later ? 'later' : '',
              full ? 'full' : '',
            ].join(' ')
            return (
              <button key={dateKey(d)} className={classes} disabled={isPast} onClick={() => pickDay(d)}>
                <span className="dn">{d.getDate()}</span>
                {full && <span className="fulltag">FULL</span>}
                <span className="mk">
                  {marks?.planned && <i className="dot" title="game proposed" />}
                  {marks?.booked && <i className="star" title="court booked">★</i>}
                </span>
              </button>
            )
          })}
        </div>

        <div className="dayhead">
          <span className="p2">{formatDay(day)}</span>
          <span className="age">{bookable && age ? `AS OF ${age}` : ''}</span>
        </div>

        <SlotPicker
          day={day}
          availability={availability}
          startIndex={start}
          minutes={minutes}
          onStart={setStart}
          onMinutes={setMinutes}
        />

        <AddTimeButton
          label={addLabel}
          onClick={handleAdd}
          disabled={saving || alreadyAdded || times.length >= MAX_VOTE_TIMES}
        />
        <PickedTimes times={times} onRemove={handleRemove} />
        <button className="shuf" onClick={handlePlan} disabled={saving}>PLAN GAME</button>
        <div className="bookmsg">{message}</div>
      </div>
    </section>
  )
}
