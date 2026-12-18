import { useEffect, useMemo, useState } from 'react'
import {
  CELLS_PER_ROW,
  LENGTHS,
  bookableFrom,
  bookingForNight,
  calendarWeeks,
  dateKey,
  dayCells,
  defaultStart,
  formatDay,
  freeCourts,
  freeForSlot,
  isBookableYet,
  isFullyBooked,
  snapshotAge,
  startOfDay,
  timeKey,
} from '../lib/booking.js'

const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']
const LENGTH_LABEL = { 60: '1H', 90: '1.5H', 120: '2H' }

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60000)
}

function lastCellEnd(cells) {
  return addMinutes(cells[cells.length - 1], 30)
}

// The day a new plan should open on: today while it still has an evening
// left, otherwise tomorrow.
function firstPlannableDay(now) {
  const today = startOfDay(now)
  const cells = dayCells(today)
  if (cells.length && lastCellEnd(cells) > addMinutes(now, 60)) return today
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

  const cells = dayCells(day)
  const counts = freeCourts(availability, day)
  const span = minutes / 30
  const bookable = isBookableYet(day, now)

  // A new day (or new snapshot) picks a sensible start; a new length keeps
  // the start when it still fits.
  useEffect(() => {
    setStart(defaultStart(counts, cells.length, minutes))
  }, [dateKey(day), availability?.updated_at])

  const startIndex = Math.min(start ?? 0, Math.max(0, cells.length - span))
  const startsAt = cells[startIndex]
  const endsAt = addMinutes(startsAt, minutes)
  const free = freeForSlot(counts, startIndex, minutes)
  const past = startsAt <= now

  const nightsByDay = new Map()
  for (const n of nights) {
    const key = dateKey(n.starts_at)
    const entry = nightsByDay.get(key) ?? { planned: false, booked: false }
    entry.planned = true
    if (bookingForNight(bookings, n.id)?.status === 'booked') entry.booked = true
    nightsByDay.set(key, entry)
  }

  async function handlePlan() {
    if (past) {
      setMessage('★ THAT TIME HAS ALREADY PASSED')
      return
    }
    await onPlan(startsAt, endsAt)
    setMessage(`★ PLANNED ${formatDay(startsAt)} ${timeKey(startsAt)}-${timeKey(endsAt)} — THE BOYS GOT A PUSH!`)
  }

  let summary
  if (past) summary = 'THAT TIME HAS PASSED'
  else if (!bookable) summary = `BOOKABLE FROM ${formatDay(bookableFrom(day))}`
  else if (free == null) summary = 'NO COURT INFO YET'
  else if (free === 2) summary = 'BOTH COURTS FREE'
  else if (free === 1) summary = '1 COURT FREE'
  else summary = 'NO COURT FREE THE WHOLE TIME'

  const age = snapshotAge(availability?.updated_at, now)
  const rows = []
  for (let i = 0; i < cells.length; i += CELLS_PER_ROW) rows.push(i)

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
                <span className="mk">
                  {marks?.planned && <i className="dot" title="game planned" />}
                  {marks?.booked && <i className="star" title="court booked">★</i>}
                </span>
              </button>
            )
          })}
        </div>
        <div className="note" style={{ marginTop: 4 }}>
          dashed weeks aren't open at cronos yet: a court booked there waits until they open
        </div>

        <div className="dayhead">
          <span className="p2">{formatDay(day)}</span>
          <span className="note" style={{ marginTop: 0 }}>
            {!bookable ? `opens ${formatDay(bookableFrom(day)).toLowerCase()}` : age ? `courts as of ${age.toLowerCase()}` : ''}
          </span>
        </div>

        {rows.map((from) => (
          <div key={from}>
            <div className="stripk">
              {cells.slice(from, from + CELLS_PER_ROW).map((c) => (
                <span key={c.getTime()}>{c.getMinutes() === 0 ? timeKey(c) : ''}</span>
              ))}
            </div>
            <div className="strip">
              {cells.slice(from, from + CELLS_PER_ROW).map((c, j) => {
                const i = from + j
                const count = counts?.[i]
                const cellPast = addMinutes(c, 30) <= now
                const picked = i >= startIndex && i < startIndex + span
                return (
                  <button
                    key={c.getTime()}
                    type="button"
                    className={`cell ${counts ? '' : 'unknown'} ${cellPast ? 'past' : ''} ${picked ? 'pick' : ''}`}
                    disabled={cellPast}
                    aria-label={`${timeKey(c)}${counts ? `, ${count} court${count === 1 ? '' : 's'} free` : ''}`}
                    onClick={() => setStart(Math.min(i, cells.length - span))}
                  >
                    {counts && count > 0 && <i style={{ height: count === 2 ? '100%' : '50%' }} />}
                  </button>
                )
              })}
            </div>
          </div>
        ))}

        <div className="lens">
          {LENGTHS.map((m) => (
            <button key={m} type="button" className={`bringbtn ${minutes === m ? 'on' : ''}`} onClick={() => setMinutes(m)}>
              {LENGTH_LABEL[m]}
            </button>
          ))}
        </div>
        <div className="slotsum">
          <span className="p2">{timeKey(startsAt)}-{timeKey(endsAt)}</span>
          <span className={free === 0 || past ? 'bad' : ''}>{summary}</span>
        </div>

        <button className="shuf" onClick={handlePlan}>PLAN GAME</button>
        <div className="bookmsg">{message}</div>
      </div>
    </section>
  )
}
