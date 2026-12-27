import { DEFAULT_ELO, applySetToRatings, kFactorForSet, kFactorsByNight } from './ratings.js'
import { dateKey, startOfWeek } from './dates.js'
import { formatNightWhen, playerName } from './nights.js'

function didWin(set, playerId) {
  if (set.team_a.includes(playerId)) return set.score_a > set.score_b
  if (set.team_b.includes(playerId)) return set.score_b > set.score_a
  return null
}

function allPlayerIds(sets) {
  const ids = new Set()
  sets.forEach((set) => {
    set.team_a.forEach((id) => ids.add(id))
    set.team_b.forEach((id) => ids.add(id))
  })
  return [...ids]
}

// Trailing run only — the most recent result and how many sets in a row it
// repeats, e.g. a W L W W tail is a 2-set win streak, not the whole history.
function trailingStreak(results) {
  if (results.length === 0) return { type: null, count: 0 }
  const type = results[results.length - 1]
  let count = 0
  for (let i = results.length - 1; i >= 0 && results[i] === type; i--) count++
  return { type, count }
}

// Ranking is always replayed from the full set log, never denormalized, so
// delete+relog of any set is trivially correct — same discipline as computeRatings.
// playerIds seeds the ranking with the full roster, including players who
// haven't played a set yet (at the default rating, 0-0, below everyone else).
export function computeRankings(sets, playerIds = []) {
  const ratings = {}
  const wins = {}
  const losses = {}
  const results = {}
  // Per player: their latest game, and their rating before it.
  const lastGame = {}
  const factors = kFactorsByNight(sets)

  sets.forEach((set) => {
    const after = applySetToRatings(ratings, set, kFactorForSet(set, factors))
    ;[...set.team_a, ...set.team_b].forEach((id) => {
      const won = didWin(set, id)
      wins[id] = (wins[id] ?? 0) + (won ? 1 : 0)
      losses[id] = (losses[id] ?? 0) + (won ? 0 : 1)
      results[id] = [...(results[id] ?? []), won ? 'W' : 'L']
      const game = set.night_id ?? set
      if (lastGame[id]?.game !== game) lastGame[id] = { game, before: ratings[id] ?? DEFAULT_ELO }
      ratings[id] = after[id]
    })
  })

  const ids = new Set(playerIds)
  allPlayerIds(sets).forEach((id) => ids.add(id))

  return [...ids]
    .map((id) => ({
      playerId: id,
      rating: Math.round(ratings[id] ?? DEFAULT_ELO),
      wins: wins[id] ?? 0,
      losses: losses[id] ?? 0,
      // What the player's latest game did to their rating.
      delta: lastGame[id] ? Math.round(ratings[id]) - Math.round(lastGame[id].before) : 0,
      streak: trailingStreak(results[id] ?? []),
    }))
    .sort((a, b) => hasPlayed(b) - hasPlayed(a) || b.rating - a.rating)
}

// Only players with a set to their name have a place in the ranking.
export function hasPlayed(ranking) {
  return ranking.wins + ranking.losses > 0
}

// One player's record: games and sets played, games won and lost, every result
// in order, and the same per partner and per opponent (most sets first).
export function playerStats(sets, playerId) {
  const nights = new Set()
  const results = []
  const partners = new Map()
  const opponents = new Map()
  let gamesWon = 0
  let gamesLost = 0

  const count = (map, id, won) => {
    const entry = map.get(id) ?? { playerId: id, wins: 0, losses: 0 }
    if (won) entry.wins += 1
    else entry.losses += 1
    map.set(id, entry)
  }

  sets.forEach((set) => {
    const won = didWin(set, playerId)
    if (won === null) return
    const inA = set.team_a.includes(playerId)
    nights.add(set.night_id ?? set)
    results.push(won ? 'W' : 'L')
    gamesWon += inA ? set.score_a : set.score_b
    gamesLost += inA ? set.score_b : set.score_a
    ;(inA ? set.team_a : set.team_b).filter((id) => id !== playerId).forEach((id) => count(partners, id, won))
    ;(inA ? set.team_b : set.team_a).forEach((id) => count(opponents, id, won))
  })

  const mostSets = (a, b) => b.wins + b.losses - (a.wins + a.losses) || b.wins - a.wins
  return {
    played: nights.size,
    wins: results.filter((r) => r === 'W').length,
    losses: results.filter((r) => r === 'L').length,
    gamesWon,
    gamesLost,
    results,
    partners: [...partners.values()].sort(mostSets),
    opponents: [...opponents.values()].sort(mostSets),
  }
}

// How many weeks in a row, Monday to Sunday, had a game. The current week only
// adds to it: it doesn't break the run while it can still get its game.
export function weeksInARow(nights, now = new Date()) {
  const weeks = new Set(nights.filter((n) => n.sets.length > 0).map((n) => dateKey(startOfWeek(n.starts_at))))
  const week = startOfWeek(now)
  if (!weeks.has(dateKey(week))) week.setDate(week.getDate() - 7)
  let count = 0
  while (weeks.has(dateKey(week))) {
    count += 1
    week.setDate(week.getDate() - 7)
  }
  return count
}

export function buildTickerItems(rankings, players, nextNight) {
  const items = []
  items.push(
    nextNight
      ? `NEXT GAME ${formatNightWhen(nextNight.starts_at, nextNight.ends_at)}`
      : 'NO COURT BOOKED YET — TAP + TO PLAN A GAME',
  )
  rankings
    .filter((r) => r.streak.count >= 2)
    .forEach((r) => {
      const kind = r.streak.type === 'W' ? 'WIN' : 'LOSS'
      items.push(`${playerName(players, r.playerId).toUpperCase()} ON A ${r.streak.count}-${kind} STREAK`)
    })
  return items
}
