import { describe, expect, it } from 'vitest'
import { DEFAULT_ELO } from './ratings.js'
import { buildTickerItems, computeRankings, hasPlayed, playerStats, weeksInARow } from './stats.js'

const set = (team_a, team_b, score_a, score_b) => ({ team_a, team_b, score_a, score_b })

describe('computeRankings', () => {
  it('is deterministic and equivalent whether a set is deleted-and-relogged or never logged', () => {
    const sets = [set(['a', 'b'], ['c', 'd'], 6, 3), set(['a', 'c'], ['b', 'd'], 4, 6)]
    expect(computeRankings(sets)).toEqual(computeRankings(sets))

    const afterDelete = computeRankings([sets[0]])
    const afterRelog = computeRankings([sets[0], sets[1]])
    expect(afterDelete).not.toEqual(afterRelog)
    expect(computeRankings(sets.slice(0, 1))).toEqual(afterDelete)
  })

  it('replaying after deleting the last set and relogging a corrected score matches a log that never had the mistake', () => {
    const wrong = set(['a', 'c'], ['b', 'd'], 6, 4)
    const corrected = set(['a', 'c'], ['b', 'd'], 4, 6)
    const firstSet = set(['a', 'b'], ['c', 'd'], 6, 3)
    const relogged = [firstSet, corrected]
    expect(computeRankings([firstSet, wrong].slice(0, -1).concat(corrected))).toEqual(computeRankings(relogged))
    expect(computeRankings(relogged)).not.toEqual(computeRankings([firstSet, wrong]))
  })

  it('seeds the full roster, defaulting players with no sets logged', () => {
    const sets = [set(['a', 'b'], ['c', 'd'], 6, 3)]
    const rankings = computeRankings(sets, ['a', 'b', 'c', 'd', 'e'])
    const e = rankings.find((r) => r.playerId === 'e')
    expect(e).toMatchObject({ rating: DEFAULT_ELO, wins: 0, losses: 0, delta: 0, streak: { type: null, count: 0 } })
    expect(rankings).toHaveLength(5)
  })

  it('tracks W-L record and ranks by rating descending', () => {
    const sets = [set(['a', 'b'], ['c', 'd'], 6, 3), set(['a', 'b'], ['c', 'd'], 6, 2)]
    const rankings = computeRankings(sets)
    const byId = Object.fromEntries(rankings.map((r) => [r.playerId, r]))
    expect(byId.a.wins).toBe(2)
    expect(byId.a.losses).toBe(0)
    expect(byId.c.wins).toBe(0)
    expect(byId.c.losses).toBe(2)
    expect(rankings[0].rating).toBeGreaterThanOrEqual(rankings[rankings.length - 1].rating)
  })

  it('takes sets without a game as games of their own for the delta', () => {
    const sets = [set(['a', 'b'], ['c', 'd'], 6, 3), set(['a', 'b'], ['c', 'd'], 6, 2)]
    const rankings = computeRankings(sets)
    const a = rankings.find((r) => r.playerId === 'a')
    expect(a.delta).toBeGreaterThan(0)
    expect(a.rating - a.delta).not.toBe(DEFAULT_ELO)
  })

  it("gives the rating change over a player's whole latest game", () => {
    const night = (id, s) => ({ ...s, night_id: id })
    const sets = [
      night(1, set(['a', 'b'], ['c', 'd'], 6, 3)),
      night(2, set(['a', 'c'], ['b', 'e'], 6, 3)),
      night(2, set(['a', 'c'], ['b', 'e'], 6, 1)),
    ]
    const before = computeRankings(sets.slice(0, 1))
    const after = computeRankings(sets)
    const rating = (list, id) => list.find((r) => r.playerId === id).rating
    const delta = (id) => after.find((r) => r.playerId === id).delta
    expect(delta('a')).toBe(rating(after, 'a') - rating(before, 'a'))
    expect(delta('e')).toBe(rating(after, 'e') - DEFAULT_ELO)
    // d sat out the second game, so theirs is still the first one.
    expect(delta('d')).toBe(rating(before, 'd') - DEFAULT_ELO)
  })

  it('puts players without a set below everyone who has played', () => {
    const rankings = computeRankings([set(['a', 'b'], ['c', 'd'], 6, 3)], ['x', 'a'])
    expect(rankings.map(hasPlayed)).toEqual([true, true, true, true, false])
    expect(rankings[4].playerId).toBe('x')
  })

  it('handles an empty log', () => {
    expect(computeRankings([])).toEqual([])
  })

  it('gives a single-set player a streak of length 1', () => {
    const rankings = computeRankings([set(['a', 'b'], ['c', 'd'], 6, 3)])
    const a = rankings.find((r) => r.playerId === 'a')
    expect(a.streak).toEqual({ type: 'W', count: 1 })
  })

  it('takes only the trailing run for an alternating record', () => {
    const sets = [
      set(['a', 'b'], ['c', 'd'], 6, 3),
      set(['a', 'b'], ['c', 'd'], 2, 6),
      set(['a', 'b'], ['c', 'd'], 6, 4),
      set(['a', 'b'], ['c', 'd'], 6, 1),
    ]
    const a = computeRankings(sets).find((r) => r.playerId === 'a')
    expect(a.streak).toEqual({ type: 'W', count: 2 })
  })
})

describe('playerStats', () => {
  const sets = [
    { ...set(['a', 'b'], ['c', 'd'], 6, 3), night_id: 1 },
    { ...set(['c', 'a'], ['b', 'd'], 2, 6), night_id: 1 },
    { ...set(['c', 'd'], ['b', 'a'], 5, 7), night_id: 2 },
    { ...set(['b', 'c'], ['d', 'e'], 6, 0), night_id: 3 },
  ]

  it('adds up games, sets and results, from either side of the net', () => {
    expect(playerStats(sets, 'a')).toMatchObject({
      played: 2,
      wins: 2,
      losses: 1,
      gamesWon: 15,
      gamesLost: 14,
      results: ['W', 'L', 'W'],
    })
  })

  it('splits the record per partner and per opponent, most sets first', () => {
    const { partners, opponents } = playerStats(sets, 'a')
    expect(partners).toEqual([
      { playerId: 'b', wins: 2, losses: 0 },
      { playerId: 'c', wins: 0, losses: 1 },
    ])
    expect(opponents).toEqual([
      { playerId: 'd', wins: 2, losses: 1 },
      { playerId: 'c', wins: 2, losses: 0 },
      { playerId: 'b', wins: 0, losses: 1 },
    ])
  })

  it('is empty for someone who has not played', () => {
    expect(playerStats(sets, 'x')).toMatchObject({ played: 0, results: [], partners: [], opponents: [] })
  })
})

describe('weeksInARow', () => {
  const night = (y, m, d) => ({ starts_at: new Date(y, m, d, 18).toISOString(), sets: [{}] })
  const now = new Date(2027, 0, 6, 12) // Wed 6 Jan

  it('counts back over the weeks with a game, across New Year', () => {
    expect(weeksInARow([night(2026, 11, 21), night(2027, 0, 3), night(2027, 0, 4)], now)).toBe(3)
  })

  it('keeps the run while this week has no game yet', () => {
    expect(weeksInARow([night(2026, 11, 27), night(2026, 11, 28)], now)).toBe(2)
  })

  it('stops at a week without a game', () => {
    expect(weeksInARow([night(2026, 11, 20), night(2027, 0, 4)], now)).toBe(1)
    expect(weeksInARow([night(2026, 11, 27)], now)).toBe(0)
  })

  it('counts a week once, and only games with scores', () => {
    expect(weeksInARow([night(2027, 0, 4), night(2027, 0, 5)], now)).toBe(1)
    expect(weeksInARow([{ ...night(2027, 0, 4), sets: [] }], now)).toBe(0)
  })
})

describe('buildTickerItems', () => {
  const players = [{ id: 'a', name: 'Nick' }]

  it('has no hardcoded content — reflects next-game and streak state', () => {
    const rankings = [{ playerId: 'a', rating: 1032, wins: 3, losses: 1, delta: 12, streak: { type: 'W', count: 3 } }]
    const items = buildTickerItems(rankings, players, null)
    expect(items).toContain('NO COURT BOOKED YET — TAP + TO PLAN A GAME')
    expect(items).toContain('NICK ON A 3-WIN STREAK')
  })

  it('omits streak callouts under 2 in a row', () => {
    const rankings = [{ playerId: 'a', rating: 1000, wins: 1, losses: 0, delta: 20, streak: { type: 'W', count: 1 } }]
    const items = buildTickerItems(rankings, players, null)
    expect(items.some((item) => item.includes('STREAK'))).toBe(false)
  })
})
