import {
  CELLS_PER_ROW,
  COURTS,
  LENGTHS,
  courtsForSlot,
  dayCells,
  freeCourts,
  isBookableYet,
} from '../lib/booking.js'
import { addMinutes, timeKey } from '../lib/dates.js'

const LENGTH_LABEL = { 60: '1H', 90: '1.5H', 120: '2H' }

// The slot a picker currently shows, clamped so it always fits the day.
export function pickedSlot(day, startIndex, minutes) {
  const cells = dayCells(day)
  const index = Math.max(0, Math.min(startIndex ?? 0, cells.length - minutes / 30))
  const startsAt = cells[index]
  return { index, startsAt, endsAt: addMinutes(startsAt, minutes) }
}

function freeLabel(courts) {
  if (courts.length === 0) return 'no court free'
  return courts.length === 2 ? 'both courts free' : `court ${courts[0]} free`
}

// Which half of a strip cell is which court.
function CourtKey() {
  return (
    <span className="courtkey" aria-hidden="true">
      {COURTS.map((c) => (
        <b key={c}>{c}</b>
      ))}
    </span>
  )
}

// A strip cell's filling: top half court 1, bottom half court 2, filled in
// when that court is free.
function CourtHalves({ courts }) {
  return COURTS.map((c) => <i key={c} className={courts?.includes(c) ? 'free' : ''} />)
}

// One day's strip of half hours (which courts are free, from the booking
// agent's snapshot), the 1h / 1.5h / 2h choice, and a summary of the slot.
// Controlled: the parent owns the day, the start cell and the length.
export default function SlotPicker({ day, availability, startIndex, minutes, onStart, onMinutes }) {
  const now = new Date()
  const cells = dayCells(day)
  const courts = freeCourts(availability, day)
  const span = minutes / 30
  const { index, startsAt, endsAt } = pickedSlot(day, startIndex, minutes)
  const free = courts && courtsForSlot(courts, index, span)
  const past = startsAt <= now

  let summary
  if (past) summary = 'THAT TIME HAS PASSED'
  // Before a week opens nobody has booked anything, so planning early pays off.
  else if (!isBookableYet(day, now)) summary = 'FIRST PICK! GET 4 PLAYERS IN'
  else if (!free) summary = 'NO COURT INFO YET'
  else if (free.length === 0) summary = 'NO COURT FREE THE WHOLE TIME'
  else summary = freeLabel(free).toUpperCase()

  const rows = []
  for (let i = 0; i < cells.length; i += CELLS_PER_ROW) rows.push(i)

  return (
    <>
      {rows.map((from) => (
        <div key={from}>
          <div className="stripk">
            <span />
            {cells.slice(from, from + CELLS_PER_ROW).map((c) => (
              <span key={c.getTime()}>{c.getMinutes() === 0 ? timeKey(c) : ''}</span>
            ))}
          </div>
          <div className="strip">
            <CourtKey />
            {cells.slice(from, from + CELLS_PER_ROW).map((c, j) => {
              const i = from + j
              const cellPast = addMinutes(c, 30) <= now
              const picked = i >= index && i < index + span
              return (
                <button
                  key={c.getTime()}
                  type="button"
                  className={`cell ${courts ? '' : 'unknown'} ${cellPast ? 'past' : ''} ${picked ? 'pick' : ''}`}
                  disabled={cellPast}
                  aria-label={`${timeKey(c)}${courts ? `, ${freeLabel(courts[i])}` : ''}`}
                  onClick={() => onStart(Math.min(i, cells.length - span))}
                >
                  <CourtHalves courts={courts?.[i]} />
                </button>
              )
            })}
          </div>
        </div>
      ))}

      <div className="lens">
        {LENGTHS.map((m) => (
          <button key={m} type="button" className={`bringbtn ${minutes === m ? 'on' : ''}`} onClick={() => onMinutes(m)}>
            {LENGTH_LABEL[m]}
          </button>
        ))}
      </div>
      <div className="slotsum">
        <div className="when p2">{timeKey(startsAt)}-{timeKey(endsAt)}</div>
        <div className={free?.length === 0 || past ? 'bad' : ''}>{summary}</div>
      </div>
    </>
  )
}
