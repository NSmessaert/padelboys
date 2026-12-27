// The three ways four players can split into two pairs: [[a, b], [c, d]].
// Empty unless there are exactly four.
export function lineUps(players) {
  if (players.length !== 4) return []
  const [a, b, c, d] = players
  return [
    [[a, b], [c, d]],
    [[a, c], [b, d]],
    [[a, d], [b, c]],
  ]
}

// Every way a set can end, as [winners' games, losers' games].
export const FULL_SET_SCORES = [0, 1, 2, 3, 4, 5, 6].map((lost) => [lost < 5 ? 6 : 7, lost])

// A set that stops because the court time is up: whoever is ahead wins it, and
// the unfinished game doesn't count. When level, a winning point decides, and
// that counts as a game (5-5 becomes 6-5).
export const STOPPED_SET_SCORES = [
  [6, 5],
  ...[5, 4, 3, 2, 1].flatMap((won) => Array.from({ length: won }, (_, i) => [won, won - 1 - i])),
]
