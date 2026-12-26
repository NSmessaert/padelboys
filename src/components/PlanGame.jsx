import { useEffect, useMemo, useState } from 'react'
import SlotPicker, { pickedSlot } from './SlotPicker.jsx'
import {
  bookableFrom,
  bookingForNight,
  calendarWeeks,
  dayCells,
  defaultStart,
  freeCourts,
  freeStarts,
  isBookableYet,
  isBookedNight,
  isFullyBooked,
  snapshotAge,
} from '../lib/booking.js'
import { addMinutes, dateKey, formatDay, startOfDay } from '../lib/dates.js'
import { formatNightWhen } from '../lib/nights.js'
import { MAX_VOTE_TIMES, MIN_VOTE_TIMES } from '../lib/votes.js'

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
// free courts, pick a length, plan. Every game is at Cronos. Or
// collect several times first and ask the group which ones they can make.
// The parent shows the new game or vote once it's there.
export default function PlanGame({ nights, bookings, availability, onPlan, onPropose }) {
  const now = new Date()
  const today = startOfDay(now)
  const weeks = useMemo(() => calendarWeeks(now), [dateKey(now)])
  const [day, setDay] = useState(() => firstPlannableDay(now))
  const [minutes, setMinutes] = useState(120)
  const [start, setStart] = useState(null)
  // The times collected for a vote; empty while planning a single game.
  const [times, setTimes] = useState([])
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  // A new day (or new snapshot) picks a sensible start; a new length keeps
  // the start when it still fits.
  useEffect(() => {
    setStart(defaultStart(freeStarts(availability, day, minutes), dayCells(day).length, minutes))
  }, [dateKey(day), availability?.updated_at])

  const { startsAt, endsAt } = pickedSlot(day, start, minutes)
  const bookable = isBookableYet(day, now)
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

  let addLabel = '+ ADD ANOTHER TIME'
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

  async function handlePropose() {
    if (times.some((t) => t.startsAt <= now)) {
      setMessage('★ ONE OF THOSE TIMES HAS ALREADY PASSED')
      return
    }
    setSaving(true)
    const ok = await onPropose(times)
    setSaving(false)
    if (ok) setTimes([])
    setMessage(ok ? '' : 'FAILED TO ASK — TRY AGAIN')
  }

  async function handlePlan() {
    if (startsAt <= now) {
      setMessage('★ THAT TIME HAS ALREADY PASSED')
      return
    }
    setSaving(true)
    const ok = await onPlan(startsAt, endsAt)
    setSaving(false)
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

        <button
          className="shuf ghost addtime"
          onClick={handleAdd}
          disabled={saving || alreadyAdded || times.length >= MAX_VOTE_TIMES}
        >
          {addLabel}
        </button>
        {times.length === 0 ? (
          <button className="shuf" onClick={handlePlan} disabled={saving}>PLAN GAME</button>
        ) : (
          <>
            <div className="picked">
              {times.map((t) => (
                <div className="loggedset" key={`${+t.startsAt}-${+t.endsAt}`}>
                  <span className="p2">{formatNightWhen(t.startsAt, t.endsAt)}</span>
                  <button type="button" className="xdel" aria-label="remove this time" onClick={() => handleRemove(t)}>X</button>
                </div>
              ))}
            </div>
            <button className="shuf" onClick={handlePropose} disabled={saving || times.length < MIN_VOTE_TIMES}>
              {times.length < MIN_VOTE_TIMES ? 'ASK WHO CAN' : `ASK WHO CAN (${times.length} TIMES)`}
            </button>
          </>
        )}
        <div className="bookmsg">{message}</div>
      </div>
    </section>
  )
}
