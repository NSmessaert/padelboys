import { describe, expect, it } from 'vitest'
import {
  MIN_NIGHT_PLAYERS,
  NIGHT_CAP,
  canDeleteSet,
  canManageNight,
  canScoreNight,
  formatMovedFrom,
  formatNightWhen,
  isFull,
  isNightToScore,
  isPendingNight,
  isReady,
  isUpcomingNight,
  joinedPlayers,
  mostRecentScoredNight,
  playersNeeded,
  soonestNight,
} from './nights.js'

describe('formatNightWhen', () => {
  it('formats a date as WEEKDAY DD MON · HH:MM', () => {
    expect(formatNightWhen('2026-08-20T20:00:00')).toBe('THU 20 AUG · 20:00')
  })
})

describe('joinedPlayers', () => {
  it('returns the players whose id is in the night\'s joined set', () => {
    const night = { playerIds: new Set(['a', 'c']) }
    const players = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    expect(joinedPlayers(night, players)).toEqual([{ id: 'a' }, { id: 'c' }])
  })
})

describe('isFull', () => {
  it('is full at the cap and not before it', () => {
    expect(isFull(NIGHT_CAP)).toBe(true)
    expect(isFull(NIGHT_CAP - 1)).toBe(false)
  })
})

describe('isReady / playersNeeded', () => {
  it('is playable from four joiners and stays playable up to the cap', () => {
    expect(isReady(MIN_NIGHT_PLAYERS - 1)).toBe(false)
    expect(isReady(MIN_NIGHT_PLAYERS)).toBe(true)
    expect(isReady(NIGHT_CAP)).toBe(true)
  })

  it('counts down to a playable night, not to a full one', () => {
    expect(playersNeeded(0)).toBe(MIN_NIGHT_PLAYERS)
    expect(playersNeeded(MIN_NIGHT_PLAYERS)).toBe(0)
    expect(playersNeeded(NIGHT_CAP)).toBe(0)
  })
})

describe('soonestNight', () => {
  it('picks the earliest starts_at', () => {
    const nights = [
      { id: 'b', starts_at: '2026-08-24T10:00:00' },
      { id: 'a', starts_at: '2026-08-20T20:00:00' },
    ]
    expect(soonestNight(nights).id).toBe('a')
  })

  it('returns null for an empty list', () => {
    expect(soonestNight([])).toBe(null)
  })
})

describe('isPendingNight / isUpcomingNight', () => {
  const now = new Date('2026-08-17T12:00:00')

  it('a past, unfinished night is pending, not upcoming', () => {
    const night = { status: 'upcoming', starts_at: '2026-08-16T18:00:00' }
    expect(isPendingNight(night, now)).toBe(true)
    expect(isUpcomingNight(night, now)).toBe(false)
  })

  it('a future, unfinished night is upcoming, not pending', () => {
    const night = { status: 'upcoming', starts_at: '2026-08-20T20:00:00' }
    expect(isPendingNight(night, now)).toBe(false)
    expect(isUpcomingNight(night, now)).toBe(true)
  })

  it('a finished night is neither, regardless of date', () => {
    const night = { status: 'finished', starts_at: '2026-08-16T18:00:00' }
    expect(isPendingNight(night, now)).toBe(false)
    expect(isUpcomingNight(night, now)).toBe(false)
  })
})

describe('isNightToScore', () => {
  const now = new Date(2026, 11, 26, 18, 0)
  const night = (count, extra = {}) => ({
    starts_at: new Date(2026, 11, 26, 15, 0).toISOString(),
    status: 'upcoming',
    playerIds: new Set(['a', 'b', 'c', 'd'].slice(0, count)),
    sets: [],
    ...extra,
  })

  it('is true once a full game has started', () => {
    expect(isNightToScore(night(4), now)).toBe(true)
    expect(isNightToScore(night(4), new Date(2026, 11, 26, 14, 0))).toBe(false)
    expect(isNightToScore(night(4, { status: 'finished' }), now)).toBe(false)
  })

  it('skips a game that never got its four players, unless it has scores', () => {
    expect(isNightToScore(night(3), now)).toBe(false)
    expect(isNightToScore(night(3, { sets: [{ id: 's' }] }), now)).toBe(true)
  })
})

describe('mostRecentScoredNight / canDeleteSet', () => {
  const unscored = { id: 'none', starts_at: '2026-08-24T20:00:00', sets: [] }
  const older = { id: 'old', starts_at: '2026-08-10T20:00:00', sets: [{ id: 's1' }] }
  const newer = { id: 'new', starts_at: '2026-08-17T20:00:00', sets: [{ id: 's2' }] }
  const nights = [unscored, older, newer]

  it('picks the latest-starting night that has any sets logged', () => {
    expect(mostRecentScoredNight(nights).id).toBe('new')
  })

  it('is null when nothing has been scored', () => {
    expect(mostRecentScoredNight([unscored])).toBe(null)
  })

  it('only the most recently scored night is deletable', () => {
    expect(canDeleteSet('new', nights)).toBe(true)
    expect(canDeleteSet('old', nights)).toBe(false)
  })
})

describe('NIGHT_CAP', () => {
  it('is one court: four players', () => {
    expect(NIGHT_CAP).toBe(4)
    expect(isFull(4)).toBe(true)
  })
})

describe('canManageNight', () => {
  const planner = { id: 'p1', is_admin: false }
  const other = { id: 'p2', is_admin: false }
  const admin = { id: 'a1', is_admin: true }
  const upcoming = { created_by: 'p1', status: 'upcoming' }
  const finished = { created_by: 'p1', status: 'finished' }

  it('lets the planner manage their own unfinished night', () => {
    expect(canManageNight(upcoming, planner)).toBe(true)
  })

  it('does not let the planner touch it once it is finished', () => {
    expect(canManageNight(finished, planner)).toBe(false)
  })

  it('does not let other players manage it', () => {
    expect(canManageNight(upcoming, other)).toBe(false)
    expect(canManageNight({ created_by: null, status: 'upcoming' }, other)).toBe(false)
  })

  it('always lets the admin manage it', () => {
    expect(canManageNight(upcoming, admin)).toBe(true)
    expect(canManageNight(finished, admin)).toBe(true)
  })

  it('is false when nobody is signed in', () => {
    expect(canManageNight(upcoming, null)).toBe(false)
  })
})

describe('canScoreNight', () => {
  const night = { playerIds: new Set(['a', 'b']) }

  it('is for whoever plays in it, and the admin', () => {
    expect(canScoreNight(night, { id: 'a' })).toBe(true)
    expect(canScoreNight(night, { id: 'z', is_admin: true })).toBe(true)
  })

  it('is not for other players or without a player', () => {
    expect(canScoreNight(night, { id: 'z' })).toBe(false)
    expect(canScoreNight(night, null)).toBe(false)
  })
})

describe('formatMovedFrom', () => {
  const iso = (d, h, mi = 0) => new Date(2026, 11, d, h, mi).toISOString()

  it('is null for a game that never moved', () => {
    expect(formatMovedFrom({ starts_at: iso(28, 19), moved_from_start: null })).toBeNull()
  })

  it('shows just the old times on the same day', () => {
    expect(formatMovedFrom({ starts_at: iso(28, 20), moved_from_start: iso(28, 19), moved_from_end: iso(28, 21) })).toBe('19:00-21:00')
  })

  it('adds the day when the game moved to another day', () => {
    expect(formatMovedFrom({ starts_at: iso(29, 19), moved_from_start: iso(28, 19), moved_from_end: iso(28, 20, 30) })).toBe(
      'MON 28 DEC · 19:00-20:30',
    )
  })
})
