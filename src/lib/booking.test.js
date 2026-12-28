import { describe, expect, it } from 'vitest'
import {
  bookAction,
  bookableFrom,
  bookingForNight,
  calendarWeeks,
  courtsForSlot,
  dayCells,
  defaultStart,
  freeCourts,
  freeStarts,
  isBookableYet,
  isFullyBooked,
  minutesBetween,
  sameTimeStart,
  slotFreeCourts,
} from './booking.js'

const night = (overrides = {}) => ({
  id: 'n1',
  starts_at: new Date(2026, 11, 30, 18, 0).toISOString(),
  ends_at: new Date(2026, 11, 30, 20, 0).toISOString(),
  status: 'upcoming',
  playerIds: new Set(['a', 'b', 'c', 'd']),
  ...overrides,
})

describe('bookingForNight', () => {
  it('prefers the live booking over older finished attempts', () => {
    const bookings = [
      { id: 'old', night_id: 'n1', status: 'failed', requested_at: '2026-12-20T10:00:00Z' },
      { id: 'live', night_id: 'n1', status: 'queued', requested_at: '2026-12-19T10:00:00Z' },
      { id: 'other', night_id: 'n2', status: 'booked', requested_at: '2026-12-21T10:00:00Z' },
    ]
    expect(bookingForNight(bookings, 'n1').id).toBe('live')
  })

  it('falls back to the most recent finished attempt', () => {
    const bookings = [
      { id: 'first', night_id: 'n1', status: 'cancelled', requested_at: '2026-12-19T10:00:00Z' },
      { id: 'second', night_id: 'n1', status: 'failed', requested_at: '2026-12-20T10:00:00Z' },
    ]
    expect(bookingForNight(bookings, 'n1').id).toBe('second')
  })

  it('is null without bookings', () => {
    expect(bookingForNight([], 'n1')).toBeNull()
  })
})

describe('bookAction', () => {
  const now = new Date(2026, 11, 18, 12, 0)

  it('allows booking with 4 players and no live booking', () => {
    expect(bookAction(night(), null, now)).toBe('book')
    expect(bookAction(night(), { status: 'failed' }, now)).toBe('book')
  })

  it('offers early booking below 4 players', () => {
    expect(bookAction(night({ playerIds: new Set(['a', 'b', 'c']) }), null, now)).toBe('early')
    expect(bookAction(night({ playerIds: new Set(['a']) }), { status: 'queued' }, now)).toBe('live')
  })

  it('does nothing for started or finished nights', () => {
    expect(bookAction(night({ starts_at: new Date(2026, 11, 18, 11, 0).toISOString() }), null, now)).toBe('past')
    expect(bookAction(night({ status: 'finished' }), null, now)).toBe('past')
  })

  it('reports a booking in progress', () => {
    for (const status of ['requested', 'queued', 'booked', 'cancel_requested']) {
      expect(bookAction(night(), { status }, now)).toBe('live')
    }
  })
})

describe('bookableFrom', () => {
  it('opens a week on Monday 00:00 two weeks before', () => {
    // Thu 7 Jan 2027 -> its week starts Mon 4 Jan -> opens Mon 21 Dec 2026
    expect(bookableFrom(new Date(2027, 0, 7, 19, 0))).toEqual(new Date(2026, 11, 21, 0, 0))
    // a Sunday belongs to the week that started the Monday before
    expect(bookableFrom(new Date(2027, 0, 10, 10, 0))).toEqual(new Date(2026, 11, 21, 0, 0))
    // a Monday night opens exactly two weeks earlier
    expect(bookableFrom(new Date(2027, 0, 4, 20, 0))).toEqual(new Date(2026, 11, 21, 0, 0))
  })

  it('tells whether that moment has passed', () => {
    const jan7 = new Date(2027, 0, 7, 19, 0)
    expect(isBookableYet(jan7, new Date(2026, 11, 20, 23, 59))).toBe(false)
    expect(isBookableYet(jan7, new Date(2026, 11, 21, 0, 0))).toBe(true)
  })
})

describe('minutesBetween', () => {
  it('uses the night length up to the 120-minute limit', () => {
    expect(minutesBetween('2026-12-30T17:00:00Z', '2026-12-30T18:30:00Z')).toBe(90)
    expect(minutesBetween('2026-12-30T17:00:00Z', '2026-12-30T20:00:00Z')).toBe(120)
    expect(minutesBetween('2026-12-30T17:00:00Z', null)).toBe(120)
  })
})

describe('planning calendar', () => {
  it('shows fixed Monday-to-Sunday weeks from the current week', () => {
    const weeks = calendarWeeks(new Date(2026, 11, 18, 19, 0)) // Fri 18 Dec
    expect(weeks).toHaveLength(5)
    expect(weeks[0][0]).toEqual(new Date(2026, 11, 14))
    expect(weeks[0][6]).toEqual(new Date(2026, 11, 20))
    expect(weeks[4][6]).toEqual(new Date(2027, 0, 17))
  })

  it('splits weekday evenings and weekend days into half hours', () => {
    expect(dayCells(new Date(2026, 11, 28))).toHaveLength(10) // Mon 17:30-22:30
    expect(dayCells(new Date(2026, 11, 27))).toHaveLength(27) // Sun 09:00-22:30
  })

  // Mon 28 Dec. Court 1 is free until 18:30 and again from 20:00, court 2 from
  // 18:00 until 19:30 and again from 20:00 until 22:00.
  const availability = {
    days: [{ date: '2026-12-28', start: '17:30', courts: [[1], [1, 2], [2], [2], [], [1, 2], [1, 2], [1, 2], [1, 2], [1]] }],
  }

  it('reads free courts per cell from the snapshot', () => {
    const courts = freeCourts(availability, new Date(2026, 11, 28))
    expect(courts).toEqual([[1], [1, 2], [2], [2], [], [1, 2], [1, 2], [1, 2], [1, 2], [1]])
    expect(freeCourts(availability, new Date(2026, 11, 29))).toBeNull()
  })

  it("can't tell from a snapshot without courts per half hour", () => {
    const old = { days: [{ date: '2026-12-28', start: '17:30', free: [1, 2, 2, 0, 0, 2, 2, 2, 2, 1] }] }
    expect(freeCourts(old, new Date(2026, 11, 28))).toBeNull()
  })

  it('counts the courts a game fits on, per start', () => {
    const day = new Date(2026, 11, 28)
    expect(freeStarts(availability, day, 60)).toEqual([1, 1, 1, 0, 0, 2, 2, 2, 1, 0])
    expect(freeStarts(availability, day, 90)).toEqual([0, 1, 0, 0, 0, 2, 2, 1, 0, 0])
    expect(freeStarts(availability, day, 120)).toEqual([0, 0, 0, 0, 0, 2, 1, 0, 0, 0])
    expect(freeStarts(availability, new Date(2026, 11, 29), 120)).toBeNull()
  })

  it('names the courts a game fits on', () => {
    const courts = freeCourts(availability, new Date(2026, 11, 28))
    expect(courtsForSlot(courts, 0, 2)).toEqual([1])
    expect(courtsForSlot(courts, 1, 3)).toEqual([2])
    expect(courtsForSlot(courts, 5, 4)).toEqual([1, 2])
    expect(courtsForSlot(courts, 0, 3)).toEqual([]) // would take changing courts
    expect(courtsForSlot(courts, 8, 4)).toEqual([]) // runs past closing time
  })

  it('recognises a fully booked day', () => {
    expect(isFullyBooked([[], [], []])).toBe(true)
    expect(isFullyBooked([[], [2], []])).toBe(false)
    expect(isFullyBooked(null)).toBe(false)
  })

  it('defaults to the first start with a court free for the whole length', () => {
    expect(defaultStart([0, 0, 1, 0, 0, 0, 0, 0, 0, 0], 10, 120)).toBe(2)
    expect(defaultStart([0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 10, 120)).toBe(6)
    expect(defaultStart(null, 10, 120)).toBe(6)
  })
})

describe('sameTimeStart', () => {
  const friday = dayCells(new Date(2027, 0, 22))
  const saturday = dayCells(new Date(2027, 0, 23))

  it('finds the same clock time on a day with other hours', () => {
    expect(sameTimeStart(friday, '18:30')).toBe(2)
    expect(sameTimeStart(saturday, '18:30')).toBe(19)
  })

  it('starts at the first cell when the day begins later', () => {
    expect(sameTimeStart(friday, '11:00')).toBe(0)
  })
})

describe('slotFreeCourts', () => {
  const at = (h, mi = 0) => new Date(2026, 11, 28, h, mi) // Mon 28 Dec
  const availability = {
    days: [{ date: '2026-12-28', start: '17:30', courts: [[1, 2], [1, 2], [2], [2], [], [], [1], [1, 2], [1, 2], [1, 2]] }],
  }

  it('counts the courts free over the whole slot', () => {
    expect(slotFreeCourts(at(17, 30), at(19, 30), availability)).toBe(1)
    expect(slotFreeCourts(at(20, 30), at(22, 30), availability)).toBe(1)
    expect(slotFreeCourts(at(21), at(22, 30), availability)).toBe(2)
  })

  it('sees a taken slot', () => {
    expect(slotFreeCourts(at(19), at(21), availability)).toBe(0)
  })

  it("doesn't count a slot that takes changing courts", () => {
    const courts = [[1], [1], [2], [2], [2], [2], [2], [2], [2], [2]]
    const split = { days: [{ date: '2026-12-28', start: '17:30', courts }] }
    expect(slotFreeCourts(at(17, 30), at(19, 30), split)).toBe(0)
    expect(slotFreeCourts(at(17, 30), at(18, 30), split)).toBe(1)
    expect(slotFreeCourts(at(18, 30), at(20, 30), split)).toBe(1)
  })

  it("is null when the snapshot can't tell", () => {
    expect(slotFreeCourts(new Date(2026, 11, 29, 19), new Date(2026, 11, 29, 21), availability)).toBeNull()
    expect(slotFreeCourts(at(19), null, availability)).toBeNull()
    expect(slotFreeCourts(at(19), at(21), null)).toBeNull()
    expect(slotFreeCourts(at(17), at(19), availability)).toBeNull()
    expect(slotFreeCourts(at(21), at(23), availability)).toBeNull()
  })
})
