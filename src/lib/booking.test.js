import { describe, expect, it } from 'vitest'
import {
  bookAction,
  bookableFrom,
  bookingForNight,
  compressStarts,
  freeStartsForDay,
  isBookableYet,
  minutesBetween,
  slotAvailability,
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

describe('slotAvailability', () => {
  const options = [
    { date: '2026-12-30', start: '18:00', end: '20:00', minutes: 120, courts_free: [1, 2] },
    { date: '2026-12-30', start: '20:30', end: '22:00', minutes: 90, courts_free: [2] },
  ]

  it('finds a free court for the slot', () => {
    expect(slotAvailability(options, new Date(2026, 11, 30, 18, 0), new Date(2026, 11, 30, 20, 0))).toEqual({
      known: true,
      free: true,
      courts: [1, 2],
    })
  })

  it('says taken when only a shorter match fits, or no start is listed', () => {
    expect(slotAvailability(options, new Date(2026, 11, 30, 20, 30), new Date(2026, 11, 30, 22, 30)).free).toBe(false)
    expect(slotAvailability(options, new Date(2026, 11, 30, 19, 0), new Date(2026, 11, 30, 21, 0)).free).toBe(false)
  })

  it('allows a 90-minute night where 90 minutes fit', () => {
    expect(slotAvailability(options, new Date(2026, 11, 30, 20, 30), new Date(2026, 11, 30, 22, 0)).free).toBe(true)
  })

  it('knows nothing about days outside the snapshot', () => {
    expect(slotAvailability(options, new Date(2027, 0, 20, 18, 0), new Date(2027, 0, 20, 20, 0))).toEqual({ known: false })
  })
})

describe('compressStarts / freeStartsForDay', () => {
  it('merges half-hour runs', () => {
    expect(compressStarts(['20:00', '17:30', '18:00', '18:30'])).toBe('17:30-18:30, 20:00')
    expect(compressStarts([])).toBe('')
  })

  it('groups a day by the longest match that fits', () => {
    const options = [
      { date: '2026-12-30', start: '17:30', minutes: 120 },
      { date: '2026-12-30', start: '18:00', minutes: 120 },
      { date: '2026-12-30', start: '21:00', minutes: 90 },
    ]
    expect(freeStartsForDay(options, new Date(2026, 11, 30))).toEqual({
      known: true,
      twoHours: '17:30-18:00',
      ninety: '21:00',
    })
    expect(freeStartsForDay(options, new Date(2026, 11, 31)).known).toBe(false)
  })
})

import { calendarWeeks, dayCells, defaultStart, freeCourts, freeForSlot, gameWindow, isFullyBooked, slotFreeCourts } from './booking.js'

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

  it('reads free courts per cell from the snapshot', () => {
    const availability = { days: [{ date: '2026-12-28', start: '17:30', free: [1, 2, 2, 0, 0, 2, 2, 2, 2, 1] }] }
    const counts = freeCourts(availability, new Date(2026, 11, 28))
    expect(counts).toEqual([1, 2, 2, 0, 0, 2, 2, 2, 2, 1])
    expect(freeCourts(availability, new Date(2026, 11, 29))).toBeNull()
    expect(freeForSlot(counts, 5, 120)).toBe(2)
    expect(freeForSlot(counts, 2, 120)).toBe(0)
    expect(freeForSlot(counts, 8, 120)).toBe(0) // runs past the end of the day
  })

  it('recognises a fully booked day', () => {
    expect(isFullyBooked([0, 0, 0])).toBe(true)
    expect(isFullyBooked([0, 1, 0])).toBe(false)
    expect(isFullyBooked(null)).toBe(false)
  })

  it('defaults to the first start with a court free for the whole length', () => {
    expect(defaultStart([0, 0, 1, 2, 2, 2, 0, 0, 0, 0], 10, 120)).toBe(2)
    expect(defaultStart(null, 10, 120)).toBe(6)
  })
})

describe('gameWindow', () => {
  const at = (y, mo, d, h, mi = 0) => new Date(y, mo, d, h, mi)

  it('shows the whole weekday evening', () => {
    const w = gameWindow(at(2026, 11, 28, 19), at(2026, 11, 28, 21)) // Mon
    expect(w).toMatchObject({ index: 3, span: 4, from: 0, to: 10 })
  })

  it('centres a weekend game in a five-hour run', () => {
    const w = gameWindow(at(2026, 11, 27, 14), at(2026, 11, 27, 15, 30)) // Sun
    expect(w).toMatchObject({ index: 10, span: 3, from: 7, to: 17 })
  })

  it('clamps to the start and end of the day', () => {
    expect(gameWindow(at(2026, 11, 27, 9), at(2026, 11, 27, 10))).toMatchObject({ from: 0, to: 10 })
    expect(gameWindow(at(2026, 11, 27, 21), at(2026, 11, 27, 22, 30))).toMatchObject({ from: 17, to: 27 })
  })

  it('gives up on games outside the court hours', () => {
    expect(gameWindow(at(2026, 11, 28, 17), at(2026, 11, 28, 19))).toBeNull()
    expect(gameWindow(at(2026, 11, 28, 18, 15), at(2026, 11, 28, 20, 15))).toBeNull()
    expect(gameWindow(at(2026, 11, 28, 21), at(2026, 11, 28, 23))).toBeNull()
  })
})

describe('slotFreeCourts', () => {
  const at = (h, mi = 0) => new Date(2026, 11, 28, h, mi) // Mon 28 Dec
  const availability = { days: [{ date: '2026-12-28', start: '17:30', free: [2, 2, 1, 1, 0, 0, 1, 2, 2, 2] }] }

  it('takes the lowest count over the slot', () => {
    expect(slotFreeCourts(at(17, 30), at(19, 30), availability)).toBe(1)
    expect(slotFreeCourts(at(20, 30), at(22, 30), availability)).toBe(1)
    expect(slotFreeCourts(at(21), at(22, 30), availability)).toBe(2)
  })

  it('sees a taken slot', () => {
    expect(slotFreeCourts(at(19), at(21), availability)).toBe(0)
  })

  it("is null when the snapshot can't tell", () => {
    expect(slotFreeCourts(new Date(2026, 11, 29, 19), new Date(2026, 11, 29, 21), availability)).toBeNull()
    expect(slotFreeCourts(at(19), null, availability)).toBeNull()
    expect(slotFreeCourts(at(19), at(21), null)).toBeNull()
  })
})
