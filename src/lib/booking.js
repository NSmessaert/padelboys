// Court booking: pure helpers for what the app shows about a night's Cronos
// booking and about free courts. The booking itself happens elsewhere (see
// supabase/functions/booking-agent): this module only reads its outcome.

export const LIVE_STATUSES = ['requested', 'queued', 'booked', 'cancel_requested']
export const MIN_PLAYERS_TO_BOOK = 4
// Cronos opens a week for booking on Monday 00:00, two weeks ahead.
export const WEEKS_AHEAD = 2

const DAY_MS = 24 * 60 * 60 * 1000
const WEEKDAY = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const MONTH = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

function pad(n) {
  return String(n).padStart(2, '0')
}

export function dateKey(date) {
  const d = new Date(date)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function timeKey(date) {
  const d = new Date(date)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatDay(date) {
  const d = new Date(date)
  return `${WEEKDAY[d.getDay()]} ${pad(d.getDate())} ${MONTH[d.getMonth()]}`
}

// The booking that describes a night right now: the live one if there is one,
// otherwise the most recent finished attempt (failed or cancelled), or null.
export function bookingForNight(bookings, nightId) {
  const mine = bookings.filter((b) => b.night_id === nightId)
  if (mine.length === 0) return null
  const live = mine.find((b) => LIVE_STATUSES.includes(b.status))
  if (live) return live
  return [...mine].sort((a, b) => new Date(b.requested_at) - new Date(a.requested_at))[0]
}

export function hasLiveBooking(booking) {
  return booking != null && LIVE_STATUSES.includes(booking.status)
}

// Monday 00:00 (local time) of the week in which the night's week becomes
// bookable at Cronos.
export function bookableFrom(startsAt) {
  const d = new Date(startsAt)
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))
  monday.setDate(monday.getDate() - 7 * WEEKS_AHEAD)
  return monday
}

export function isBookableYet(startsAt, now = new Date()) {
  return now >= bookableFrom(startsAt)
}

// What may a player with booking rights do with this night?
//   'book'     — BOOK is available
//   'need'     — fewer than 4 joined
//   'past'     — the night has started or is finished
//   'live'     — a booking is already in progress or done
export function bookAction(night, booking, now = new Date()) {
  if (night.status === 'finished' || new Date(night.starts_at) <= now) return 'past'
  if (hasLiveBooking(booking)) return 'live'
  if (night.playerIds.size < MIN_PLAYERS_TO_BOOK) return 'need'
  return 'book'
}

export function minutesBetween(startsAt, endsAt) {
  if (!endsAt) return 120
  const minutes = Math.round((new Date(endsAt) - new Date(startsAt)) / 60000)
  return minutes > 0 && minutes <= 120 ? minutes : 120
}

// Is a court free for this slot, according to the agent's latest snapshot?
//   { known: false }                          no data for that day
//   { known: true, free: false }              both courts taken (or not bookable then)
//   { known: true, free: true, courts: [1] }  free on these courts
// The snapshot lists, per possible start time, the longest match that fits
// (120 or 90 minutes) and on which courts.
export function slotAvailability(options, startsAt, endsAt) {
  const date = dateKey(startsAt)
  const sameDay = (options ?? []).filter((o) => o.date === date)
  if (sameDay.length === 0) return { known: false }
  const wanted = minutesBetween(startsAt, endsAt)
  const at = sameDay.find((o) => o.start === timeKey(startsAt))
  if (!at || at.minutes < wanted) return { known: true, free: false }
  return { known: true, free: true, courts: at.courts_free }
}

// '17:30', '18:00', '18:30', '20:00' -> '17:30-18:30, 20:00'
export function compressStarts(starts) {
  const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  const runs = []
  for (const t of [...starts].sort()) {
    const last = runs[runs.length - 1]
    if (last && minutes(t) - minutes(last[last.length - 1]) === 30) last.push(t)
    else runs.push([t])
  }
  return runs.map((r) => (r.length === 1 ? r[0] : `${r[0]}-${r[r.length - 1]}`)).join(', ')
}

// Free start times on a day, grouped by the longest match that fits.
export function freeStartsForDay(options, day) {
  const date = dateKey(day)
  const sameDay = (options ?? []).filter((o) => o.date === date)
  return {
    known: sameDay.length > 0,
    twoHours: compressStarts(sameDay.filter((o) => o.minutes >= 120).map((o) => o.start)),
    ninety: compressStarts(sameDay.filter((o) => o.minutes === 90).map((o) => o.start)),
  }
}

// How old the snapshot is, for "updated 5 min ago".
export function snapshotAge(updatedAt, now = new Date()) {
  if (!updatedAt) return null
  const minutes = Math.max(0, Math.round((now - new Date(updatedAt)) / 60000))
  if (minutes < 60) return `${minutes} MIN AGO`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} H AGO`
  return `${Math.round((now - new Date(updatedAt)) / DAY_MS)} DAYS AGO`
}
