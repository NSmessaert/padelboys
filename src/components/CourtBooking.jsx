import { useState } from 'react'
import { AUTO_BOOK_PLAYERS, bookAction, bookableFrom, formatDay, isBookableYet, slotAvailability } from '../lib/booking.js'

// The Cronos court for one night: its booking status for everyone, and the
// BOOK / CANCEL controls for players with booking rights. A full game requests
// its court by itself; BOOK NOW does it before that. Booking itself is
// done by the admin's booking agent; this only records the request and shows
// what the agent reported back.
export default function CourtBooking({ night, booking, me, availability, onBook, onCancelBooking }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const canBook = me?.can_book === true
  const action = bookAction(night, booking)
  const now = new Date()

  async function run(fn) {
    setBusy(true)
    setError('')
    const result = await fn()
    if (result !== true) setError(result || 'SOMETHING WENT WRONG')
    setBusy(false)
  }

  const status = describe(booking, night, availability, now)

  return (
    <div className="courtline">
      <span>
        {status.label}
        {status.note && <span className="note" style={{ display: 'block', marginTop: 2 }}>{status.note}</span>}
        {error && <span className="note" style={{ display: 'block', color: 'var(--pink)' }}>★ {error}</span>}
      </span>
      {canBook && action === 'book' && (
        <button type="button" className="joinbtn" disabled={busy} onClick={() => run(() => onBook(night.id))}>
          {booking?.status === 'failed' ? 'TRY AGAIN' : 'BOOK'}
        </button>
      )}
      {canBook && action === 'early' && (
        <button type="button" className="calbtn" disabled={busy} onClick={() => run(() => onBook(night.id))}>
          {booking?.status === 'failed' ? 'TRY AGAIN' : 'BOOK NOW'}
        </button>
      )}
      {canBook && ['requested', 'queued', 'booked'].includes(booking?.status) && action !== 'past' && (
        <button type="button" className="xdel" disabled={busy} onClick={() => run(() => onCancelBooking(booking.id))}>
          {booking.status === 'booked' ? 'CANCEL COURT' : 'CANCEL'}
        </button>
      )}
    </div>
  )
}

function describe(booking, night, availability, now) {
  switch (booking?.status) {
    case 'requested':
      return { label: 'COURT: BOOKING…', note: 'the booking agent picks this up shortly' }
    case 'queued':
      return {
        label: 'COURT: QUEUED',
        note: `booked when the week opens, ${formatDay(bookableFrom(night.starts_at))} 00:00`,
      }
    case 'booked':
      return { label: `COURT ${booking.court} BOOKED`, note: 'at cronos' }
    case 'cancel_requested':
      return { label: 'COURT: CANCELLING…', note: null }
    case 'failed':
      return { label: 'COURT: BOOKING FAILED', note: booking.message?.toLowerCase() ?? null }
    default:
      break
  }

  if (night.playerIds.size < AUTO_BOOK_PLAYERS) {
    return { label: 'COURT: NOT BOOKED', note: `books itself at ${AUTO_BOOK_PLAYERS} players` }
  }
  if (!isBookableYet(night.starts_at, now)) {
    return { label: 'COURT: NOT BOOKED', note: `bookable from ${formatDay(bookableFrom(night.starts_at))}` }
  }
  const free = slotAvailability(availability?.options, night.starts_at, night.ends_at)
  if (!free.known) return { label: 'COURT: NOT BOOKED', note: null }
  return free.free
    ? { label: 'COURT: NOT BOOKED', note: `free right now on court ${free.courts.join(' + ')}` }
    : { label: 'COURT: NOT BOOKED', note: 'no court free at this time right now' }
}
