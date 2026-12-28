import { describe, expect, it } from 'vitest'
import { formatWeeksAway } from './dates.js'

describe('formatWeeksAway', () => {
  const monday = new Date(2026, 11, 28, 11, 30)
  const jan = (day, hour = 18) => new Date(2027, 0, day, hour).toISOString()

  it('counts calendar weeks from Monday to Sunday', () => {
    expect(formatWeeksAway([jan(3)], monday)).toBe('THIS WEEK') // Sunday
    expect(formatWeeksAway([jan(4), jan(10)], monday)).toBe('NEXT WEEK')
    expect(formatWeeksAway([jan(18), jan(22)], monday)).toBe('IN 3 WEEKS')
    expect(formatWeeksAway([jan(4)], new Date(2027, 0, 3, 23))).toBe('NEXT WEEK') // seen on Sunday evening
  })

  it('names the span when the dates are in different weeks', () => {
    expect(formatWeeksAway([jan(20), jan(5)], monday)).toBe('IN 1-3 WEEKS')
    expect(formatWeeksAway([jan(1), jan(5)], monday)).toBe('COMING 2 WEEKS')
  })

  it('is right across a clock change', () => {
    expect(formatWeeksAway([new Date(2027, 2, 29, 18)], new Date(2027, 2, 22, 9))).toBe('NEXT WEEK')
    expect(formatWeeksAway([new Date(2027, 10, 1, 18)], new Date(2027, 9, 25, 9))).toBe('NEXT WEEK')
  })
})
