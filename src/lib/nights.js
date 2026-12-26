import { formatDay, formatTimeRange } from './dates.js'

// A night is one court: exactly four players, and the database caps joins at
// four too (see night_cap_four_planner_controls.sql).
export const MIN_NIGHT_PLAYERS = 4
export const NIGHT_CAP = 4

export function formatNightWhen(start, end) {
  return `${formatDay(start)} · ${formatTimeRange(start, end)}`
}

// What a moved game used to be, for its "WAS ..." tag: just the times when
// it stayed on the same day, the day too when it didn't.
export function formatMovedFrom(night) {
  if (!night.moved_from_start) return null
  const time = formatTimeRange(night.moved_from_start, night.moved_from_end)
  const day = formatDay(night.moved_from_start)
  return day === formatDay(night.starts_at) ? time : `${day} · ${time}`
}

export function joinedPlayers(night, players) {
  return players.filter((p) => night.playerIds.has(p.id))
}

export function playerName(players, id) {
  return players.find((p) => p.id === id)?.name ?? '???'
}

// "ANN+BOB", for a team.
export function teamNames(players, ids) {
  return ids.map((id) => playerName(players, id)).join('+')
}

export function isFull(joinedCount) {
  return joinedCount >= NIGHT_CAP
}

// Enough to play, but more can still join until the night is full.
export function isReady(joinedCount) {
  return joinedCount >= MIN_NIGHT_PLAYERS
}

export function playersNeeded(joinedCount) {
  return Math.max(0, MIN_NIGHT_PLAYERS - joinedCount)
}

export function soonestNight(nights) {
  if (nights.length === 0) return null
  return nights.reduce((soonest, night) =>
    new Date(night.starts_at) < new Date(soonest.starts_at) ? night : soonest,
  )
}

// A night keeps status 'upcoming' until explicitly finished; once its date
// has passed it's "pending" — waiting for a scorekeeper in the log tab —
// rather than shown as a future night to plan around.
export function isPendingNight(night, now = new Date()) {
  return night.status !== 'finished' && new Date(night.starts_at) < now
}

// A pending night that was really played: one that never got its players has
// nothing to score, so it just drops off the log tab.
export function isNightToScore(night, now = new Date()) {
  return isPendingNight(night, now) && (isReady(night.playerIds.size) || night.sets.length > 0)
}

export function isUpcomingNight(night, now = new Date()) {
  return night.status !== 'finished' && new Date(night.starts_at) >= now
}

// Delete + relog is restricted to whichever night — finished or still
// pending — is the most recently scheduled one with any sets logged, so an
// older night can't be rewritten once a newer one has scores.
export function mostRecentScoredNight(nights) {
  const scored = nights.filter((n) => n.sets.length > 0)
  if (scored.length === 0) return null
  return scored.reduce((latest, n) => (new Date(n.starts_at) > new Date(latest.starts_at) ? n : latest))
}

export function canDeleteSet(nightId, nights) {
  return mostRecentScoredNight(nights)?.id === nightId
}

// The first account ever created is the admin (see create_player in the
// accounts migration). The flag is enforced in Postgres too; this only decides
// which controls to show.
export function isAdmin(player) {
  return player?.is_admin === true
}

// Deleting a night or changing its time: the admin always, and whoever
// planned it while it isn't finished. Mirrors current_player_can_manage_night()
// in Postgres, which is what actually enforces it.
export function canManageNight(night, player) {
  if (!player) return false
  if (isAdmin(player)) return true
  return night.created_by != null && night.created_by === player.id && night.status !== 'finished'
}

// Logging and deleting sets, and finishing the night: whoever plays in it, and
// the admin. Mirrors current_player_can_score_night() in Postgres.
export function canScoreNight(night, player) {
  if (!player) return false
  return isAdmin(player) || night.playerIds.has(player.id)
}
