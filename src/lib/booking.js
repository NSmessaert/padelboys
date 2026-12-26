// Court booking: pure helpers for what the app shows about a night's Cronos
// booking and about free courts. The booking itself happens elsewhere (see
// supabase/functions/booking-agent): this module only reads its outcome.

import { addMinutes, dateKey, startOfDay, timeKey } from './dates.js'

const LIVE_STATUSES = ['requested', 'queued', 'booked', 'cancel_requested']
// A game with this many players requests its court by itself (see
// auto_book_at_four.sql, which is what actually does it).
export const AUTO_BOOK_PLAYERS = 4
// Cronos opens a week for booking on Monday 00:00, two weeks ahead.
const WEEKS_AHEAD = 2

const DAY_MS = 24 * 60 * 60 * 1000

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
const DAY_HOURS = {
  weekday: { start: '17:30', end: '22:30' },
  weekend: { start: '09:00', end: '22:30' },
}
export const LENGTHS = [60, 90, 120]
const CALENDAR_WEEKS = WEEKS_AHEAD + 1 + 2 // this week, the bookable ones, and two more
export const CELLS_PER_ROW = 10 // five hours per strip row

function atTime(day, hhmm) {
  const d = new Date(day)
  d.setHours(Number(hhmm.slice(0, 2)), Number(hhmm.slice(3)), 0, 0)
  return d
}

function hoursFor(day) {
  const wd = new Date(day).getDay()
  return wd === 0 || wd === 6 ? DAY_HOURS.weekend : DAY_HOURS.weekday
}

// The half-hour cells of a day, as Date objects for their start.
export function dayCells(day) {
  const { start, end } = hoursFor(day)
  const cells = []
  for (let t = atTime(day, start); t < atTime(day, end); t = addMinutes(t, 30)) cells.push(t)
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

// The agent's snapshot of one day, or null when it doesn't cover that day.
//   free: courts free (0, 1 or 2) per half hour
//   fits: per game length, on how many courts a game starting at that half
//         hour fits without changing courts
function snapshotDay(availability, day) {
  const entry = (availability?.days ?? []).find((d) => d.date === dateKey(day))
  return entry && Array.isArray(entry.free) ? entry : null
}

// The snapshot's values lined up with the day's cells, or null when its start
// isn't one of them.
function perCell(entry, day, values) {
  const cells = dayCells(day)
  const first = cells.findIndex((c) => timeKey(c) === entry.start)
  if (first < 0) return null
  return cells.map((_, i) => {
    const v = values[i - first]
    return v === 0 || v === 1 || v === 2 ? v : 0
  })
}

// Free courts (0, 1 or 2) per half-hour cell of a day, or null when the
// snapshot doesn't cover that day.
export function freeCourts(availability, day) {
  const entry = snapshotDay(availability, day)
  return entry && perCell(entry, day, entry.free)
}

// On how many courts a game of `minutes` fits, per half-hour cell it could
// start in, or null when the snapshot doesn't cover that day. A court counts
// only if it's free the whole time: court 1 for the first hour and court 2 for
// the second is no use. Snapshots without `fits` (from an older agent) can't
// see that, so for those it's the lowest count over the game's cells.
export function freeStarts(availability, day, minutes) {
  const entry = snapshotDay(availability, day)
  if (!entry) return null
  const fits = entry.fits?.[minutes]
  if (Array.isArray(fits)) return perCell(entry, day, fits)
  const counts = perCell(entry, day, entry.free)
  const n = minutes / 30
  return counts && counts.map((_, i) => (i + n > counts.length ? 0 : Math.min(...counts.slice(i, i + n))))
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

// Courts free for a game's whole slot, from the agent's snapshot. Null when
// the snapshot can't tell: the day isn't in it yet, or the game doesn't line
// up with the court hours.
export function slotFreeCourts(startsAt, endsAt, availability) {
  if (!endsAt) return null
  const w = gameWindow(startsAt, endsAt)
  if (!w) return null
  const starts = freeStarts(availability, startOfDay(startsAt), w.span * 30)
  return starts && starts[w.index]
}

// A day inside the snapshot with no cell free on either court.
export function isFullyBooked(counts) {
  return counts != null && counts.length > 0 && counts.every((c) => c === 0)
}

// First start with a court free for the whole game (see freeStarts), else the
// latest start that fits at all (so an unknown or full day still gets a
// sensible default).
export function defaultStart(starts, cellCount, minutes) {
  const last = Math.max(0, cellCount - minutes / 30)
  const first = (starts ?? []).findIndex((free) => free > 0)
  if (first >= 0) return first
  return last
}
