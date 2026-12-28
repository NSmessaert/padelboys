// Court booking: pure helpers for what the app shows about a night's court
// booking and about free courts. The booking itself happens elsewhere (see
// supabase/functions/booking-agent): this module only reads its outcome.

import { addMinutes, dateKey, startOfDay, timeKey } from './dates.js'

const LIVE_STATUSES = ['requested', 'queued', 'booked', 'cancel_requested']
// A game with this many players requests its court by itself (see
// auto_book_at_four.sql, which is what actually does it).
export const AUTO_BOOK_PLAYERS = 4
// The booking tool opens a week on Monday 00:00, two weeks ahead.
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
// bookable.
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

// Bookable hours the group plays in: working-day evenings, and weekends all
// day. Each day is split into half-hour cells.
const DAY_HOURS = {
  weekday: { start: '17:30', end: '22:30' },
  weekend: { start: '09:00', end: '22:30' },
}
export const LENGTHS = [60, 90, 120]
export const COURTS = [1, 2]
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

// Which courts are free ([], [1], [2] or [1, 2]) per half-hour cell of a day,
// from the agent's snapshot. Null when the snapshot doesn't cover that day, or
// its start isn't one of the day's cells.
export function freeCourts(availability, day) {
  const entry = (availability?.days ?? []).find((d) => d.date === dateKey(day))
  if (!Array.isArray(entry?.courts)) return null
  const cells = dayCells(day)
  const first = cells.findIndex((c) => timeKey(c) === entry.start)
  if (first < 0) return null
  return cells.map((_, i) => entry.courts[i - first] ?? [])
}

// The courts free for `span` half hours from cell `index` on, given a day's
// freeCourts. A court counts only if it's free the whole time: the agent books
// one court per game.
export function courtsForSlot(courts, index, span) {
  const slot = courts.slice(index, index + span)
  return slot.length < span ? [] : COURTS.filter((c) => slot.every((free) => free.includes(c)))
}

// On how many courts a game of `minutes` fits, per half-hour cell it could
// start in, or null when the snapshot doesn't cover that day.
export function freeStarts(availability, day, minutes) {
  const courts = freeCourts(availability, day)
  if (!courts) return null
  return courts.map((_, i) => courtsForSlot(courts, i, minutes / 30).length)
}

// Courts free for a game's whole slot, from the agent's snapshot. Null when
// the snapshot can't tell: the day isn't in it yet, or the game doesn't line
// up with the court hours.
export function slotFreeCourts(startsAt, endsAt, availability) {
  if (!endsAt) return null
  const start = new Date(startsAt)
  const day = startOfDay(start)
  const cells = dayCells(day)
  const index = cells.findIndex((c) => c.getTime() === start.getTime())
  const minutes = (new Date(endsAt) - start) / 60000
  if (index < 0 || minutes < 30 || index + minutes / 30 > cells.length) return null
  return freeStarts(availability, day, minutes)?.[index] ?? null
}

// A day inside the snapshot with no cell free on either court.
export function isFullyBooked(courts) {
  return courts != null && courts.length > 0 && courts.every((free) => free.length === 0)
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

// The start on another day at the same clock time ("17:30"), or the closest
// one before it. A day that only starts later begins at its first cell.
export function sameTimeStart(cells, time) {
  return Math.max(0, cells.findLastIndex((c) => timeKey(c) <= time))
}
