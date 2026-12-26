import { describe, expect, it } from 'vitest'
import { leadingTime, splitVotes } from './votes.js'

const night = (id, vote_id = null, extra = {}) => ({
  id,
  vote_id,
  status: 'upcoming',
  court_booked: false,
  starts_at: `2027-01-${id.slice(1).padStart(2, '0')}T17:30:00Z`,
  ...extra,
})
const booking = (night_id, status) => ({ id: `b-${night_id}`, night_id, status, requested_at: '2027-01-01T00:00:00Z' })
const ids = ({ games, votes }) => ({ games: games.map((n) => n.id), votes: votes.map((v) => [v.id, v.nights.map((n) => n.id)]) })

describe('splitVotes', () => {
  const nights = [night('n1'), night('n14', 'v'), night('n12', 'v'), night('n13', 'v')]

  it('keeps an open vote together, in order of time', () => {
    expect(ids(splitVotes(nights, []))).toEqual({ games: ['n1'], votes: [['v', ['n12', 'n13', 'n14']]] })
  })

  it('leaves only the winner once it has a court request', () => {
    for (const status of ['requested', 'queued', 'booked', 'cancel_requested']) {
      expect(ids(splitVotes(nights, [booking('n13', status)]))).toEqual({ games: ['n1', 'n13'], votes: [] })
    }
  })

  it('brings the other times back when the booking fails or is cancelled', () => {
    for (const status of ['failed', 'cancelled']) {
      expect(ids(splitVotes(nights, [booking('n13', status)])).votes).toEqual([['v', ['n12', 'n13', 'n14']]])
    }
  })

  it('keeps a finished winner without the others', () => {
    const played = [night('n12', 'v', { status: 'finished' }), night('n13', 'v')]
    expect(ids(splitVotes(played, []))).toEqual({ games: ['n12'], votes: [] })
  })
})

describe('leadingTime', () => {
  const time = (id, players, taken = false) => ({ night: { id, playerIds: new Set(players) }, taken })
  const lead = (...times) => leadingTime(times).night.id

  it('is the time with the most players, the earliest on a tie', () => {
    expect(lead(time('a', 'x'), time('b', 'xyz'), time('c', 'xyz'))).toBe('b')
    expect(lead(time('a', 'x'), time('b', 'x'))).toBe('a')
  })

  it('skips times without a court left, unless there are no others', () => {
    expect(lead(time('a', 'xyz', true), time('b', 'x'))).toBe('b')
    expect(lead(time('a', 'x', true), time('b', 'xy', true))).toBe('b')
  })
})
