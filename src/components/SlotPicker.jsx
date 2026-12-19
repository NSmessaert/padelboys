import {
  CELLS_PER_ROW,
  LENGTHS,
  bookableFrom,
  dayCells,
  formatDay,
  freeCourts,
  freeForSlot,
  gameWindow,
  isBookableYet,
  startOfDay,
  timeKey,
} from '../lib/booking.js'

const LENGTH_LABEL = { 60: '1H', 90: '1.5H', 120: '2H' }

export function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60000)
}

// The slot a picker currently shows, clamped so it always fits the day.
export function pickedSlot(day, startIndex, minutes) {
  const cells = dayCells(day)
  const index = Math.max(0, Math.min(startIndex ?? 0, cells.length - minutes / 30))
  const startsAt = cells[index]
  return { index, startsAt, endsAt: addMinutes(startsAt, minutes) }
}

// One day's strip of half hours (bar height = courts free, from the booking
// agent's snapshot), the 1h / 1.5h / 2h choice, and a summary of the slot.
// Controlled: the parent owns the day, the start cell and the length.
export default function SlotPicker({ day, availability, startIndex, minutes, onStart, onMinutes }) {
  const now = new Date()
  const cells = dayCells(day)
  const counts = freeCourts(availability, day)
  const span = minutes / 30
  const { index, startsAt, endsAt } = pickedSlot(day, startIndex, minutes)
  const free = freeForSlot(counts, index, minutes)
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
            {cells.slice(from, from + CELLS_PER_ROW).map((c) => (
              <span key={c.getTime()}>{c.getMinutes() === 0 ? timeKey(c) : ''}</span>
            ))}
          </div>
          <div className="strip">
            {cells.slice(from, from + CELLS_PER_ROW).map((c, j) => {
              const i = from + j
              const count = counts?.[i]
              const cellPast = addMinutes(c, 30) <= now
              const picked = i >= index && i < index + span
              return (
                <button
                  key={c.getTime()}
                  type="button"
                  className={`cell ${counts ? '' : 'unknown'} ${cellPast ? 'past' : ''} ${picked ? 'pick' : ''}`}
                  disabled={cellPast}
                  aria-label={`${timeKey(c)}${counts ? `, ${count} court${count === 1 ? '' : 's'} free` : ''}`}
                  onClick={() => onStart(Math.min(i, cells.length - span))}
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
// courts-free bars from the agent's snapshot behind it.
export function GameStrip({ startsAt, endsAt, availability }) {
  const w = gameWindow(startsAt, endsAt)
  if (!w) return null
  const counts = freeCourts(availability, startOfDay(new Date(startsAt)))
  const shown = w.cells.slice(w.from, w.to)
  const cols = { gridTemplateColumns: `repeat(${shown.length}, 1fr)` }

  return (
    <div className="gamestrip" aria-hidden="true">
      <div className="stripk" style={cols}>
        {shown.map((c) => (
          <span key={c.getTime()}>{c.getMinutes() === 0 ? timeKey(c) : ''}</span>
        ))}
      </div>
      <div className="strip" style={cols}>
        {shown.map((c, j) => {
          const i = w.from + j
          const count = counts?.[i]
          const picked = i >= w.index && i < w.index + w.span
          return (
            <span key={c.getTime()} className={`cell ${counts ? '' : 'unknown'} ${picked ? 'pick' : ''}`}>
              {counts && count > 0 && <i style={{ height: count === 2 ? '100%' : '50%' }} />}
            </span>
          )
        })}
      </div>
    </div>
  )
}
