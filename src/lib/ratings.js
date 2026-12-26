export const DEFAULT_ELO = 1000
export const ELO_K = 32
export const NIGHT_K_BUDGET = 96

function teamRating(ratings, teamIds) {
  return teamIds.reduce((sum, id) => sum + (ratings?.[id] ?? DEFAULT_ELO), 0)
}

export function isValidScore(scoreA, scoreB) {
  return (
    Number.isInteger(scoreA) &&
    Number.isInteger(scoreB) &&
    scoreA >= 0 &&
    scoreA <= 7 &&
    scoreB >= 0 &&
    scoreB <= 7 &&
    scoreA !== scoreB
  )
}

// Rounds get shorter as the group grows — a four-player night is 3 full sets,
// a five-player night is 15 short ones — so a flat K would make one night worth
// five times another. Instead every player swings the same budget per night,
// split across the rounds they actually played:
//   K = 96 / (rounds x 4 / players) = 24 x players / rounds
// A 4-player, 3-round night lands back on exactly ELO_K, so nothing that has
// already been logged in the old format shifts.
export function nightKFactor(playerCount, roundCount) {
  if (!playerCount || !roundCount) return ELO_K
  return (NIGHT_K_BUDGET * playerCount) / (4 * roundCount)
}

// Sets carry their night_id. Anything without one — a hand-built set in a test,
// or a row from before nights were tracked — falls back to the flat K.
export function kFactorsByNight(sets) {
  const nights = new Map()
  sets.forEach((set) => {
    if (set.night_id == null) return
    const entry = nights.get(set.night_id) ?? { rounds: 0, players: new Set() }
    entry.rounds += 1
    ;[...set.team_a, ...set.team_b].forEach((id) => entry.players.add(id))
    nights.set(set.night_id, entry)
  })
  const factors = new Map()
  nights.forEach((entry, nightId) => {
    factors.set(nightId, nightKFactor(entry.players.size, entry.rounds))
  })
  return factors
}

export function kFactorForSet(set, factors) {
  return factors.get(set?.night_id) ?? ELO_K
}

function expectedScore(ratingA, ratingB) {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400))
}

// Team rating = average of its players; each player's rating moves by the
// same delta as their team, based on the team-average expected score.
export function applySetToRatings(ratings, set, k = ELO_K) {
  const ratingA = teamRating(ratings, set.team_a) / set.team_a.length
  const ratingB = teamRating(ratings, set.team_b) / set.team_b.length
  const expectedA = expectedScore(ratingA, ratingB)
  const actualA = set.score_a > set.score_b ? 1 : 0
  const next = { ...ratings }
  set.team_a.forEach((id) => {
    next[id] = (ratings[id] ?? DEFAULT_ELO) + k * (actualA - expectedA)
  })
  set.team_b.forEach((id) => {
    next[id] = (ratings[id] ?? DEFAULT_ELO) + k * ((1 - actualA) - (1 - expectedA))
  })
  return next
}

// Ratings are never stored — always replayed from the full set log in order,
// so delete+relog of a set is trivially correct. The per-night K is derived
// from the same log, so an abandoned night is simply scored as the shorter
// night it turned out to be.
export function computeRatings(sets) {
  const factors = kFactorsByNight(sets)
  return sets.reduce((ratings, set) => applySetToRatings(ratings, set, kFactorForSet(set, factors)), {})
}
