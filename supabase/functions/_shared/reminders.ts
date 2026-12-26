import { dateAndMinutesInBrussels } from './format.ts'

// A game gets one reminder: at 16:00 on the day itself, or at 20:00 the evening
// before when it starts too early for that.
const SAME_DAY_HOUR = 16
const EVENING_BEFORE_HOUR = 20
const EARLY_GAME_BEFORE = 17 * 60 // minutes since midnight

const DAY_MS = 24 * 60 * 60 * 1000

export function dueReminder(startsAt: string, now: Date): 'today' | 'tomorrow' | null {
  const game = dateAndMinutesInBrussels(startsAt)
  const clock = dateAndMinutesInBrussels(now.toISOString())
  const hour = Math.floor(clock.minutes / 60)
  const early = game.minutes < EARLY_GAME_BEFORE

  if (hour === SAME_DAY_HOUR && !early && game.date === clock.date) return 'today'
  if (hour === EVENING_BEFORE_HOUR && early) {
    const tomorrow = dateAndMinutesInBrussels(new Date(now.getTime() + DAY_MS).toISOString()).date
    if (game.date === tomorrow) return 'tomorrow'
  }
  return null
}
