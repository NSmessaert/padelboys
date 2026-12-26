import { dateAndMinutesInBrussels } from './format.ts'

// free: courts free per half hour. fits: per game length in minutes, on how
// many courts a game starting at that half hour fits without changing courts
// (missing in snapshots from an older agent).
export type SnapshotDay = { date: string; start: string; free: number[]; fits?: Record<string, number[]> }

// Courts free for a game's whole slot according to the agent's snapshot:
// `fits` if it has it, else the lowest count over its half hours. Null when the snapshot can't tell
// (day not covered, or the slot doesn't line up with its half hours).
export function slotFreeCourts(days: SnapshotDay[], startsAt: string, endsAt: string | null): number | null {
  if (!endsAt) return null
  const start = dateAndMinutesInBrussels(startsAt)
  const span = (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / (30 * 60000)
  const day = days.find((d) => d.date === start.date)
  if (!day || !Number.isInteger(span) || span < 1) return null
  const [h, m] = day.start.split(':').map(Number)
  const offset = (start.minutes - (h * 60 + m)) / 30
  if (!Number.isInteger(offset) || offset < 0 || offset + span > day.free.length) return null
  return day.fits?.[span * 30]?.[offset] ?? Math.min(...day.free.slice(offset, offset + span))
}
