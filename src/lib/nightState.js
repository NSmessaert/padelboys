// The nights as App keeps them in memory: turning database rows into that
// shape, and the small updates that follow a tap or a realtime event. Every
// function returns new state and leaves its input alone.

export const NOTHING_BROUGHT = { balls: false, drinks: false }

export function toSet(row) {
  return {
    id: row.id,
    night_id: row.night_id,
    set_index: row.set_index,
    team_a: row.team_a,
    team_b: row.team_b,
    score_a: row.score_a,
    score_b: row.score_b,
  }
}

// The game_nights columns the app uses. Loading and realtime updates both go
// through here, so a new column only has to be added in this one place.
export function nightFields(row) {
  return {
    id: row.id,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    status: row.status,
    court_booked: row.court_booked ?? false,
    moved_from_start: row.moved_from_start ?? null,
    moved_from_end: row.moved_from_end ?? null,
    created_by: row.created_by ?? null,
    schedule: row.schedule ?? null,
  }
}

export function toNight(row) {
  const joins = row.night_players ?? []
  return {
    ...nightFields(row),
    playerIds: new Set(joins.map((np) => np.player_id)),
    // playerId → { balls, drinks }: what each joined player says they'll bring.
    bringing: new Map(joins.map((np) => [np.player_id, toBringing(np)])),
    sets: (row.sets ?? []).map(toSet).sort((a, b) => a.set_index - b.set_index),
  }
}

export function toBringing(row) {
  return { balls: !!row.brings_balls, drinks: !!row.brings_drinks }
}

function updateNight(nights, nightId, update) {
  return nights.map((n) => (n.id === nightId ? update(n) : n))
}

export function patchNight(nights, nightId, patch) {
  return updateNight(nights, nightId, (n) => ({ ...n, ...patch }))
}

export function addNight(nights, night) {
  return nights.some((n) => n.id === night.id) ? nights : [...nights, night]
}

// Joining or leaving clears the schedule, as the database does: it would
// otherwise name the wrong players.
export function addJoin(nights, nightId, playerId) {
  return updateNight(nights, nightId, (n) => {
    const bringing = new Map(n.bringing)
    if (!bringing.has(playerId)) bringing.set(playerId, NOTHING_BROUGHT)
    return { ...n, playerIds: new Set(n.playerIds).add(playerId), bringing, schedule: null }
  })
}

export function removeJoin(nights, nightId, playerId) {
  return updateNight(nights, nightId, (n) => {
    const playerIds = new Set(n.playerIds)
    playerIds.delete(playerId)
    const bringing = new Map(n.bringing)
    bringing.delete(playerId)
    return { ...n, playerIds, bringing, schedule: null }
  })
}

export function setBringing(nights, nightId, playerId, bringing) {
  return updateNight(nights, nightId, (n) =>
    n.playerIds.has(playerId) ? { ...n, bringing: new Map(n.bringing).set(playerId, bringing) } : n,
  )
}

export function addSet(nights, nightId, set) {
  return updateNight(nights, nightId, (n) =>
    n.sets.some((s) => s.id === set.id)
      ? n
      : { ...n, sets: [...n.sets, set].sort((a, b) => a.set_index - b.set_index) },
  )
}

export function removeSet(nights, nightId, setId) {
  return updateNight(nights, nightId, (n) => ({ ...n, sets: n.sets.filter((s) => s.id !== setId) }))
}
