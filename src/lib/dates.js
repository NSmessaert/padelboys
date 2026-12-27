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

export function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60000)
}
