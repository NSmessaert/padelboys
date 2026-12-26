import { dateAndMinutesInBrussels } from './format.ts'

// courts: which courts are free ([], [1], [2] or [1, 2]) per half hour.
// free: how many that is. Only app versions from before `courts` read it.
export type SnapshotDay = { date: string; start: string; free: number[]; courts?: number[][] }

// On how many courts a game's slot is free the whole time, according to the
// agent's snapshot. Null when the snapshot can't tell (day not covered, or the
// slot doesn't line up with its half hours).
export function slotFreeCourts(days: SnapshotDay[], startsAt: string, endsAt: string | null): number | null {
  if (!endsAt) return null
  const start = dateAndMinutesInBrussels(startsAt)
  const span = (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / (30 * 60000)
  const day = days.find((d) => d.date === start.date)
  if (!day?.courts || !Number.isInteger(span) || span < 1) return null
  const [h, m] = day.start.split(':').map(Number)
  const offset = (start.minutes - (h * 60 + m)) / 30
  if (!Number.isInteger(offset) || offset < 0 || offset + span > day.courts.length) return null
  const slot = day.courts.slice(offset, offset + span)
  return [1, 2].filter((court) => slot.every((free) => free.includes(court))).length
}
