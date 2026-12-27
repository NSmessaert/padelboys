import { describe, expect, it } from 'vitest'
import { FULL_SET_SCORES, STOPPED_SET_SCORES, lineUps } from './scores.js'

describe('lineUps', () => {
  it('gives every pair of the four exactly once', () => {
    const pairs = lineUps(['a', 'b', 'c', 'd']).flat().map((pair) => pair.join(''))
    expect(pairs.sort()).toEqual(['ab', 'ac', 'ad', 'bc', 'bd', 'cd'])
  })

  it('puts all four in every line-up', () => {
    lineUps(['a', 'b', 'c', 'd']).forEach((teams) => expect(teams.flat().sort()).toEqual(['a', 'b', 'c', 'd']))
  })

  it('needs exactly four players', () => {
    expect(lineUps(['a', 'b', 'c'])).toEqual([])
    expect(lineUps(['a', 'b', 'c', 'd', 'e'])).toEqual([])
  })
})

describe('set scores', () => {
  it('lists the scores a finished set can have', () => {
    expect(FULL_SET_SCORES.map((s) => s.join('-'))).toEqual(['6-0', '6-1', '6-2', '6-3', '6-4', '7-5', '7-6'])
  })

  it('lists the scores a set can stop at, with a winner', () => {
    expect(STOPPED_SET_SCORES).toHaveLength(16)
    STOPPED_SET_SCORES.forEach(([won, lost]) => {
      expect(won).toBeGreaterThan(lost)
      expect(lost).toBeGreaterThanOrEqual(0)
    })
  })

  it('has no score twice', () => {
    const all = [...FULL_SET_SCORES, ...STOPPED_SET_SCORES].map((s) => s.join('-'))
    expect(new Set(all).size).toBe(all.length)
  })
})
