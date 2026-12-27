import { describe, expect, it } from 'vitest'
import { DEFAULT_ELO, ELO_K, computeRatings, nightKFactor } from './ratings.js'

describe('nightKFactor', () => {
  it('leaves a four-player, three-round night on the original flat K', () => {
    expect(nightKFactor(4, 3)).toBe(ELO_K)
  })

  it('gives every group size the same rating budget per night', () => {
    ;[[4, 3], [5, 15], [6, 12]].forEach(([players, rounds]) => {
      const roundsEach = (rounds * 4) / players
      expect(nightKFactor(players, rounds) * roundsEach).toBe(96)
    })
  })

  it('scores an abandoned night as the shorter night it turned out to be', () => {
    expect(nightKFactor(5, 5)).toBe(24)
    expect(nightKFactor(5, 15)).toBe(8)
  })
})

describe('computeRatings', () => {
  const set = (team_a, team_b, score_a, score_b) => ({ team_a, team_b, score_a, score_b })

  it('is deterministic and moves winners up, losers down', () => {
    const sets = [set(['a', 'b'], ['c', 'd'], 6, 3), set(['a', 'c'], ['b', 'd'], 6, 2)]
    const ratings = computeRatings(sets)
    expect(computeRatings(sets)).toEqual(ratings)
    expect(ratings.a).toBeGreaterThan(DEFAULT_ELO)
    expect(ratings.d).toBeLessThan(DEFAULT_ELO)
  })

  it('is equivalent whether a set is deleted-and-relogged or never logged', () => {
    const sets = [set(['a', 'b'], ['c', 'd'], 6, 3), set(['a', 'c'], ['b', 'd'], 4, 6)]
    const relogged = [sets[0], sets[1]]
    expect(computeRatings(relogged)).toEqual(computeRatings(sets))

    const afterDelete = computeRatings([sets[0]])
    const afterRelog = computeRatings([sets[0], sets[1]])
    expect(afterDelete).not.toEqual(afterRelog)
    expect(computeRatings(sets.slice(0, 1))).toEqual(afterDelete)
  })
})
