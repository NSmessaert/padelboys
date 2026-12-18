import { useEffect, useMemo, useState } from 'react'
import SlotPicker, { addMinutes, pickedSlot } from './SlotPicker.jsx'
import {
  bookableFrom,
  bookingForNight,
  calendarWeeks,
  dateKey,
  dayCells,
  defaultStart,
  formatDay,
  freeCourts,
  isBookableYet,
  isFullyBooked,
  snapshotAge,
  startOfDay,
  timeKey,
} from '../lib/booking.js'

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

// Plan a game: pick a day in the calendar, tap a start time on the strip of
// free courts, pick a length, plan. Every game is at Cronos.
export default function PlanGame({ nights, bookings, availability, onPlan }) {
  const now = new Date()
  const today = startOfDay(now)
  const weeks = useMemo(() => calendarWeeks(now), [dateKey(now)])
  const [day, setDay] = useState(() => firstPlannableDay(now))
  const [minutes, setMinutes] = useState(120)
  const [start, setStart] = useState(null)
  const [message, setMessage] = useState('')

  // A new day (or new snapshot) picks a sensible start; a new length keeps
  // the start when it still fits.
  useEffect(() => {
    setStart(defaultStart(freeCourts(availability, day), dayCells(day).length, minutes))
  }, [dateKey(day), availability?.updated_at])

  const { startsAt, endsAt } = pickedSlot(day, start, minutes)
  const bookable = isBookableYet(day, now)
  const age = snapshotAge(availability?.updated_at, now)

  const nightsByDay = new Map()
  for (const n of nights) {
    const key = dateKey(n.starts_at)
    const entry = nightsByDay.get(key) ?? { planned: false, booked: false }
    if (bookingForNight(bookings, n.id)?.status === 'booked' || n.court_booked) entry.booked = true
    else entry.planned = true
    nightsByDay.set(key, entry)
  }

  async function handlePlan() {
    if (startsAt <= now) {
      setMessage('★ THAT TIME HAS ALREADY PASSED')
      return
    }
    await onPlan(startsAt, endsAt)
    setMessage(`★ PLANNED ${formatDay(startsAt)} ${timeKey(startsAt)}-${timeKey(endsAt)} — THE BOYS GOT A PUSH!`)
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
              <button key={dateKey(d)} className={classes} disabled={isPast} onClick={() => setDay(d)}>
                <span className="dn">{d.getDate()}</span>
                {full && <span className="fulltag">FULL</span>}
                <span className="mk">
                  {marks?.planned && <i className="dot" title="game planned" />}
                  {marks?.booked && <i className="star" title="court booked">★</i>}
                </span>
              </button>
            )
          })}
        </div>

        <div className="dayhead">
          <span className="p2">{formatDay(day)}</span>
          <span className="age">
            {!bookable ? `OPENS ${formatDay(bookableFrom(day))}` : age ? `AS OF ${age}` : ''}
          </span>
        </div>

        <SlotPicker
          day={day}
          availability={availability}
          startIndex={start}
          minutes={minutes}
          onStart={setStart}
          onMinutes={setMinutes}
        />

        <button className="shuf" onClick={handlePlan}>PLAN GAME</button>
        <div className="bookmsg">{message}</div>
      </div>
    </section>
  )
}
