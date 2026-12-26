import { AUTO_BOOK_PLAYERS, bookAction, bookableFrom, isBookableYet } from '../lib/booking.js'
import { formatDay } from '../lib/dates.js'

// The Cronos court for a time that has none yet (once it's booked, the game
// gets a BookedCard instead): the booking status for everyone, and BOOK /
// CANCEL for players with booking rights once there is something to do. A full
// time requests its court by itself; booking it earlier is in the ... menu.
// Booking itself is done by the admin's booking agent; this only shows what
// the agent reported back.
export default function CourtBooking({ night, booking, taken, canBook, busy, error, onBook, onCancel }) {
  const action = bookAction(night, booking)
  const failed = booking?.status === 'failed'
  const status = describe(night, booking, taken)

  return (
    <div className="courtline">
      <span>
        {status.label}
        {status.note && <span className="note">{status.note}</span>}
        {error && <span className="note bad">★ {error}</span>}
      </span>
      {canBook && !taken && (action === 'book' || (action === 'early' && failed)) && (
        <button type="button" className="joinbtn" disabled={busy} onClick={onBook}>
          {failed ? 'TRY AGAIN' : 'BOOK'}
        </button>
      )}
      {canBook && action === 'live' && (
        <button type="button" className="xdel" disabled={busy} onClick={onCancel}>
          CANCEL
        </button>
      )}
    </div>
  )
}

function describe(night, booking, taken) {
  switch (booking?.status) {
    case 'requested':
      return { label: 'COURT: BOOKING…', note: 'the booking agent picks this up shortly' }
    case 'queued':
      return {
        label: 'COURT: QUEUED',
        note: `booked when the week opens, ${formatDay(bookableFrom(night.starts_at))} 00:00`,
      }
    case 'failed':
      return { label: 'COURT: BOOKING FAILED', note: booking.message?.toLowerCase() ?? null }
    default:
      break
  }
  if (taken) return { label: 'no court left right now' }
  if (!isBookableYet(night.starts_at)) return { label: `bookable from ${formatDay(bookableFrom(night.starts_at))}` }
  if (night.playerIds.size < AUTO_BOOK_PLAYERS) return { label: `court gets booked at ${AUTO_BOOK_PLAYERS} players` }
  return { label: 'court not booked' }
}
