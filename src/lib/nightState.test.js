import { describe, expect, it } from 'vitest'
import { addJoin, addNight, addSet, nightFields, patchNight, removeJoin, removeSet, setBringing, toNight } from './nightState.js'

const row = {
  id: 'n1',
  starts_at: '2026-12-30T17:00:00Z',
  ends_at: '2026-12-30T19:00:00Z',
  status: 'upcoming',
  created_by: 'a',
  schedule: [{ a: ['a', 'b'], b: ['c', 'd'] }],
  night_players: [{ player_id: 'a', brings_balls: true, brings_drinks: false }],
  sets: [
    { id: 's2', night_id: 'n1', set_index: 1 },
    { id: 's1', night_id: 'n1', set_index: 0 },
  ],
}

describe('toNight', () => {
  it('collects who joined, what they bring and the sets in order', () => {
    const night = toNight(row)
    expect([...night.playerIds]).toEqual(['a'])
    expect(night.bringing.get('a')).toEqual({ balls: true, drinks: false })
    expect(night.sets.map((s) => s.id)).toEqual(['s1', 's2'])
  })

  it('copes with a bare row, as realtime inserts deliver it', () => {
    const night = toNight({ id: 'n2', starts_at: row.starts_at, status: 'upcoming' })
    expect(night).toMatchObject({ court_booked: false, moved_from_start: null, schedule: null, sets: [] })
    expect(night.playerIds.size).toBe(0)
  })
})

describe('a realtime update of a night', () => {
  it('replaces its columns and keeps its players and sets', () => {
    const before = toNight(row)
    const [after] = patchNight([before], 'n1', nightFields({ ...row, court_booked: true, schedule: null }))
    expect(after).toMatchObject({ court_booked: true, schedule: null })
    expect(after.playerIds).toBe(before.playerIds)
    expect(after.sets).toBe(before.sets)
  })
})

describe('joining and leaving', () => {
  it('clears the schedule and leaves the previous state alone', () => {
    const nights = [toNight(row)]
    const [joined] = addJoin(nights, 'n1', 'b')
    expect([...joined.playerIds]).toEqual(['a', 'b'])
    expect(joined.bringing.get('b')).toEqual({ balls: false, drinks: false })
    expect(joined.schedule).toBeNull()
    expect(nights[0].playerIds.size).toBe(1)

    const [left] = removeJoin([joined], 'n1', 'a')
    expect([...left.playerIds]).toEqual(['b'])
    expect(left.bringing.has('a')).toBe(false)
  })

  it('keeps what a player brings when the same join arrives twice', () => {
    const [again] = addJoin([toNight(row)], 'n1', 'a')
    expect(again.bringing.get('a').balls).toBe(true)
  })

  it('ignores items from somebody who is not in the game', () => {
    const nights = [toNight(row)]
    expect(setBringing(nights, 'n1', 'x', { balls: true, drinks: true })[0]).toBe(nights[0])
  })
})

describe('adding the same thing twice', () => {
  it('keeps one night and one set', () => {
    const nights = [toNight(row)]
    expect(addNight(nights, toNight(row))).toBe(nights)
    expect(addSet(nights, 'n1', { id: 's1', set_index: 0 })[0].sets).toHaveLength(2)
    expect(removeSet(nights, 'n1', 's1')[0].sets.map((s) => s.id)).toEqual(['s2'])
  })
})
