import {
  CELLS_PER_ROW,
  COURTS,
  LENGTHS,
  bookableFrom,
  dayCells,
  freeCourts,
  freeStarts,
  gameWindow,
  isBookableYet,
} from '../lib/booking.js'
import { addMinutes, formatDay, startOfDay, timeKey } from '../lib/dates.js'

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
  const free = freeStarts(availability, day, minutes)?.[index]
  const past = startsAt <= now

  let summary
  if (past) summary = 'THAT TIME HAS PASSED'
  else if (!isBookableYet(day, now)) summary = `BOOKABLE FROM ${formatDay(bookableFrom(day))}`
  else if (free == null) summary = 'NO COURT INFO YET'
  else if (free === 2) summary = 'BOTH COURTS FREE'
  else if (free === 1) summary = '1 COURT FREE'
  else summary = 'NO COURT FREE THE WHOLE TIME'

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
        <div className={free === 0 || past ? 'bad' : ''}>{summary}</div>
      </div>
    </>
  )
}

// Read-only version of the strip for a planned game: the game's half hours
// outlined like a picked slot, so its length shows at a glance, with the
// free courts from the agent's snapshot behind it.
export function GameStrip({ startsAt, endsAt, availability }) {
  const w = gameWindow(startsAt, endsAt)
  if (!w) return null
  const courts = freeCourts(availability, startOfDay(new Date(startsAt)))
  const shown = w.cells.slice(w.from, w.to)
  const cols = { gridTemplateColumns: `var(--key) repeat(${shown.length}, 1fr)` }

  return (
    <div className="gamestrip" aria-hidden="true">
      <div className="stripk" style={cols}>
        <span />
        {shown.map((c) => (
          <span key={c.getTime()}>{c.getMinutes() === 0 ? timeKey(c) : ''}</span>
        ))}
      </div>
      <div className="strip" style={cols}>
        <CourtKey />
        {shown.map((c, j) => {
          const i = w.from + j
          const picked = i >= w.index && i < w.index + w.span
          return (
            <span key={c.getTime()} className={`cell ${courts ? '' : 'unknown'} ${picked ? 'pick' : ''}`}>
              <CourtHalves courts={courts?.[i]} />
            </span>
          )
        })}
      </div>
    </div>
  )
}
