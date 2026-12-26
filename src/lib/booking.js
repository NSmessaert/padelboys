// Court booking: pure helpers for what the app shows about a night's Cronos
// booking and about free courts. The booking itself happens elsewhere (see
// supabase/functions/booking-agent): this module only reads its outcome.

export const LIVE_STATUSES = ['requested', 'queued', 'booked', 'cancel_requested']
// A game with this many players requests its court by itself (see
// auto_book_at_four.sql, which is what actually does it).
export const AUTO_BOOK_PLAYERS = 4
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

// A game whose court is booked (or being cancelled, which still holds it).
export function isBookedNight(night, booking) {
  return ['booked', 'cancel_requested'].includes(booking?.status) || night.court_booked === true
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
//   'early'    — fewer than 4 joined: it books itself at 4, or BOOK NOW
//   'past'     — the night has started or is finished
//   'live'     — a booking is already in progress or done
export function bookAction(night, booking, now = new Date()) {
  if (night.status === 'finished' || new Date(night.starts_at) <= now) return 'past'
  if (hasLiveBooking(booking)) return 'live'
  if (night.playerIds.size < AUTO_BOOK_PLAYERS) return 'early'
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

// ── Planning calendar ───────────────────────────────────────────────────────

// Bookable hours at Cronos that the group plays in: working-day evenings, and
// weekends all day. Each day is split into half-hour cells.
export const DAY_HOURS = {
  weekday: { start: '17:30', end: '22:30' },
  weekend: { start: '09:00', end: '22:30' },
}
export const LENGTHS = [60, 90, 120]
export const CALENDAR_WEEKS = WEEKS_AHEAD + 1 + 2 // this week, the bookable ones, and two more
export const CELLS_PER_ROW = 10 // five hours per strip row

function atTime(day, hhmm) {
  const d = new Date(day)
  d.setHours(Number(hhmm.slice(0, 2)), Number(hhmm.slice(3)), 0, 0)
  return d
}

export function startOfDay(date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

export function hoursFor(day) {
  const wd = new Date(day).getDay()
  return wd === 0 || wd === 6 ? DAY_HOURS.weekend : DAY_HOURS.weekday
}

// The half-hour cells of a day, as Date objects for their start.
export function dayCells(day) {
  const { start, end } = hoursFor(day)
  const cells = []
  for (let t = atTime(day, start); t < atTime(day, end); t = new Date(t.getTime() + 30 * 60000)) cells.push(t)
  return cells
}

// Fixed weeks, Monday to Sunday, starting with the week of `now`.
export function calendarWeeks(now = new Date(), weeks = CALENDAR_WEEKS) {
  const today = startOfDay(now)
  const monday = new Date(today)
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday)
      d.setDate(monday.getDate() + w * 7 + i)
      return d
    }),
  )
}

// Free courts (0, 1 or 2) per half-hour cell of a day, from the agent's
// snapshot, or null when the snapshot doesn't cover that day.
export function freeCourts(availability, day) {
  const entry = (availability?.days ?? []).find((d) => d.date === dateKey(day))
  if (!entry || !Array.isArray(entry.free)) return null
  const cells = dayCells(day)
  const first = cells.findIndex((c) => timeKey(c) === entry.start)
  if (first < 0) return null
  return cells.map((_, i) => {
    const v = entry.free[i - first]
    return v === 0 || v === 1 || v === 2 ? v : 0
  })
}

// Where a game sits in its day's half-hour cells, and which run of `size`
// cells to show around it: the game roughly centred, clamped to the day.
// Weekday evenings are exactly one row, so they always show 17:30-22:30.
// Null when the game doesn't line up with the day's cells (an old game
// planned outside the court hours, say).
export function gameWindow(startsAt, endsAt, size = CELLS_PER_ROW) {
  const start = new Date(startsAt)
  const cells = dayCells(startOfDay(start))
  const index = cells.findIndex((c) => c.getTime() === start.getTime())
  const span = Math.round((new Date(endsAt) - start) / (30 * 60000))
  if (index < 0 || span < 1 || index + span > cells.length) return null
  const show = Math.min(size, cells.length)
  const from = Math.max(0, Math.min(index - Math.floor((show - span) / 2), cells.length - show))
  return { cells, index, span, from, to: from + show }
}

// Courts free for the whole of a slot: the lowest count over its cells.
export function freeForSlot(counts, startIndex, minutes) {
  if (!counts) return null
  const n = minutes / 30
  if (startIndex < 0 || startIndex + n > counts.length) return 0
  return Math.min(...counts.slice(startIndex, startIndex + n))
}

// Courts free for a game's whole slot, from the agent's snapshot. Null when
// the snapshot can't tell: the day isn't in it yet, or the game doesn't line
// up with the court hours.
export function slotFreeCourts(startsAt, endsAt, availability) {
  if (!endsAt) return null
  const w = gameWindow(startsAt, endsAt)
  if (!w) return null
  const counts = freeCourts(availability, startOfDay(new Date(startsAt)))
  if (!counts) return null
  return Math.min(...counts.slice(w.index, w.index + w.span))
}

// A day inside the snapshot with no cell free on either court.
export function isFullyBooked(counts) {
  return counts != null && counts.length > 0 && counts.every((c) => c === 0)
}

// First start that fits `minutes` with a court free, else the latest start
// that fits at all (so an unknown or full day still gets a sensible default).
export function defaultStart(counts, cellCount, minutes) {
  const n = minutes / 30
  const last = cellCount - n
  if (last < 0) return 0
  if (counts) {
    for (let i = 0; i <= last; i++) if (freeForSlot(counts, i, minutes) > 0) return i
  }
  return last
}
