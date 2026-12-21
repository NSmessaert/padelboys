// Mirrors src/lib/nights.js#formatNightWhen so push copy matches the app's
// own "WEEKDAY DD MON · HH:MM" style, in the group's home timezone.
const TIME_ZONE = 'Europe/Brussels'

export function formatNightWhen(startsAt: string): string {
  const date = new Date(startsAt)
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  const weekday = get('weekday').toUpperCase()
  const day = get('day')
  const month = get('month').toUpperCase()
  const hour = get('hour')
  const minute = get('minute')
  return `${weekday} ${day} ${month} · ${hour}:${minute}`
}

// The hour (0-23) on the clock in Brussels, so a UTC schedule can act at a
// fixed local time across daylight saving changes.
export function hourInBrussels(now: Date): number {
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', hour12: false }).format(now)
  return Number(hour) % 24
}

export function isTodayInBrussels(startsAt: string, now: Date): boolean {
  const dayOf = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(d)
  return dayOf(new Date(startsAt)) === dayOf(now)
}

function brusselsParts(iso: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    year: 'numeric',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  const hour = String(Number(get('hour')) % 24).padStart(2, '0')
  return { weekday: get('weekday'), year: get('year'), month: get('month'), day: get('day'), hour, minute: get('minute') }
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

// "SAT 27 DEC", in Brussels.
export function formatDayInBrussels(iso: string): string {
  const p = brusselsParts(iso)
  return `${p.weekday.toUpperCase()} ${p.day} ${MONTHS[Number(p.month) - 1]}`
}

// "19:00-21:00" (or just "19:00" without an end), in Brussels.
export function formatRangeInBrussels(startIso: string, endIso: string | null): string {
  const clock = (iso: string) => {
    const p = brusselsParts(iso)
    return `${p.hour}:${p.minute}`
  }
  return endIso ? `${clock(startIso)}-${clock(endIso)}` : clock(startIso)
}

// The Brussels calendar date ("2026-12-27") and minutes since midnight, to
// line a game up with the agent's per-day courts-free snapshot.
export function dateAndMinutesInBrussels(iso: string): { date: string; minutes: number } {
  const p = brusselsParts(iso)
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) }
}
