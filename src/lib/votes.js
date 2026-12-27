import { bookingForNight, hasLiveBooking } from './booking.js'

// A game with several possible times is a vote. Each time is a normal night;
// the nights of one vote share a vote_id (see vote_on_a_time.sql).
export const MAX_VOTE_TIMES = 10

// A time has won once it has a court request. Mirrors vote_won_by_other() in
// Postgres.
function hasWon(night, bookings) {
  return night.status === 'finished' || night.court_booked || hasLiveBooking(bookingForNight(bookings, night.id))
}

// Splits the nights into
//   games — planned on their own, or the winning time of a vote
//   votes — [{ id, nights }] still open, times in order
// The other times of a vote with a winner are in neither. They come back by
// themselves when the winner loses its court request.
export function splitVotes(nights, bookings) {
  const games = []
  const byVote = new Map()
  for (const night of nights) {
    if (!night.vote_id) games.push(night)
    else byVote.set(night.vote_id, [...(byVote.get(night.vote_id) ?? []), night])
  }

  const votes = []
  for (const [id, times] of byVote) {
    const winners = times.filter((n) => hasWon(n, bookings))
    if (winners.length > 0) games.push(...winners)
    else votes.push({ id, nights: times.sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)) })
  }
  return { games, votes }
}

// The time to show off on a game's card: the one closest to being played,
// then the earliest. Times without a court left only count when there is
// nothing else. `times`: [{ night, taken }], in order.
export function leadingTime(times) {
  const open = times.filter((t) => !t.taken)
  return (open.length > 0 ? open : times).reduce((best, t) =>
    t.night.playerIds.size > best.night.playerIds.size ? t : best,
  )
}
