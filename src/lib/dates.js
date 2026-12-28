// Date helpers shared by the planning calendar, the game cards and the ticker.
// Everything is in the device's own time zone.

const WEEKDAY = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const MONTH = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

function pad(n) {
  return String(n).padStart(2, '0')
}

// "2026-12-30"
export function dateKey(date) {
  const d = new Date(date)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// "18:00"
export function timeKey(date) {
  const d = new Date(date)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// "18:00-20:00", or just "18:00" without an end.
export function formatTimeRange(start, end) {
  return end ? `${timeKey(start)}-${timeKey(end)}` : timeKey(start)
}

// "WED 30 DEC"
export function formatDay(date) {
  const d = new Date(date)
  return `${WEEKDAY[d.getDay()]} ${pad(d.getDate())} ${MONTH[d.getMonth()]}`
}

export function startOfDay(date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

// Monday 00:00 of the week a date falls in.
export function startOfWeek(date) {
  const d = startOfDay(date)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

// How far away some dates are, in calendar weeks from Monday to Sunday: "THIS
// WEEK", "NEXT WEEK" or "IN 3 WEEKS". Null when they fall in different weeks.
export function formatWeeksAway(dates, now = new Date()) {
  // Rounded, as a week with a clock change isn't exactly seven days long.
  const away = dates.map((d) => Math.round((startOfWeek(d) - startOfWeek(now)) / (7 * 24 * 60 * 60 * 1000)))
  const [weeks] = away
  if (away.some((w) => w !== weeks)) return null
  if (weeks <= 0) return 'THIS WEEK'
  return weeks === 1 ? 'NEXT WEEK' : `IN ${weeks} WEEKS`
}

export function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60000)
}
