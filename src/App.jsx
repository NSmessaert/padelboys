import { useEffect, useRef, useState } from 'react'
import Splash from './components/Splash.jsx'
import Header, { Ticker } from './components/Header.jsx'
import BottomNav from './components/BottomNav.jsx'
import EmptyView from './components/EmptyView.jsx'
import Onboarding from './components/Onboarding.jsx'
import Account from './components/Account.jsx'
import NextGame from './components/NextGame.jsx'
import Matches from './components/Matches.jsx'
import Log from './components/Log.jsx'
import Ranking from './components/Ranking.jsx'
import Stats from './components/Stats.jsx'
import UpdateToast from './components/UpdateToast.jsx'
import { supabase } from './lib/supabaseClient.js'
import { bookingForNight, isBookedNight } from './lib/booking.js'
import { hasSeenOnboarding, markOnboardingSeen } from './lib/identity.js'
import { unsubscribeFromPush } from './lib/push.js'
import { isAdmin, isPendingNight, isUpcomingNight, soonestNight } from './lib/nights.js'
import { checkForUpdate, watchForUpdates } from './lib/swUpdate.js'
import { computeRatings, generateSchedule } from './lib/schedule.js'
import { buildTickerItems, computeRankings } from './lib/stats.js'

function toSet(row) {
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

function toNight(row) {
  return {
    id: row.id,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    status: row.status,
    at_cronos: row.at_cronos ?? true,
    court_booked: row.court_booked ?? false,
    moved_from_start: row.moved_from_start ?? null,
    moved_from_end: row.moved_from_end ?? null,
    created_by: row.created_by ?? null,
    schedule: row.schedule ?? null,
    playerIds: new Set((row.night_players ?? []).map((np) => np.player_id)),
    // playerId → { balls, drinks }: what each joined player says they'll bring.
    bringing: new Map(
      (row.night_players ?? []).map((np) => [np.player_id, { balls: !!np.brings_balls, drinks: !!np.brings_drinks }]),
    ),
    sets: (row.sets ?? []).map(toSet).sort((a, b) => a.set_index - b.set_index),
  }
}

const NOTHING_BROUGHT = { balls: false, drinks: false }

function addJoin(nights, nightId, joinedPlayerId) {
  return nights.map((n) => {
    if (n.id !== nightId) return n
    const bringing = new Map(n.bringing)
    if (!bringing.has(joinedPlayerId)) bringing.set(joinedPlayerId, NOTHING_BROUGHT)
    return { ...n, playerIds: new Set(n.playerIds).add(joinedPlayerId), bringing, schedule: null }
  })
}

function setBringing(nights, nightId, playerId, bringing) {
  return nights.map((n) => {
    if (n.id !== nightId || !n.playerIds.has(playerId)) return n
    const next = new Map(n.bringing)
    next.set(playerId, bringing)
    return { ...n, bringing: next }
  })
}

function setCourtBooked(nights, nightId, courtBooked) {
  return nights.map((n) => (n.id === nightId ? { ...n, court_booked: courtBooked } : n))
}

function removeJoin(nights, nightId, leftPlayerId) {
  return nights.map((n) => {
    if (n.id !== nightId) return n
    const playerIds = new Set(n.playerIds)
    playerIds.delete(leftPlayerId)
    const bringing = new Map(n.bringing)
    bringing.delete(leftPlayerId)
    return { ...n, playerIds, bringing, schedule: null }
  })
}

function addSet(nights, nightId, set) {
  return nights.map((n) =>
    n.id === nightId && !n.sets.some((s) => s.id === set.id)
      ? { ...n, sets: [...n.sets, set].sort((a, b) => a.set_index - b.set_index) }
      : n,
  )
}

function removeSet(nights, nightId, setId) {
  return nights.map((n) => (n.id === nightId ? { ...n, sets: n.sets.filter((s) => s.id !== setId) } : n))
}

export default function App() {
  const [started, setStarted] = useState(false)
  const [view, setView] = useState('home')
  const [players, setPlayers] = useState([])
  const [nights, setNights] = useState([])
  // Cronos court bookings (one row per BOOK) and the booking agent's latest
  // snapshot of when a court is free. Both are only readable once let in.
  const [bookings, setBookings] = useState([])
  const [availability, setAvailability] = useState(null)
  // undefined while Supabase restores the session (or finishes the Google
  // redirect), then the session or null.
  const [session, setSession] = useState(undefined)
  const userId = session?.user?.id ?? null
  const [pwaHintSeen, setPwaHintSeen] = useState(() => hasSeenOnboarding())
  const [shuffleToken, setShuffleToken] = useState(null)
  const [updateAvailable, setUpdateAvailable] = useState(false)
  // The roster and the nights load in parallel. Rankings and stats are derived
  // from both, so nothing data-driven renders until both have answered —
  // otherwise a night that lands first refers to players we don't have yet.
  const [rosterLoaded, setRosterLoaded] = useState(false)
  const [nightsLoaded, setNightsLoaded] = useState(false)
  const loaded = rosterLoaded && nightsLoaded

  function loadRoster() {
    supabase
      .from('players')
      .select('*')
      .order('sort_order')
      .then(({ data, error }) => {
        if (error) console.error('failed to load roster', error)
        else setPlayers(data ?? [])
        setRosterLoaded(true)
      })
  }

  function loadNights() {
    supabase
      .from('game_nights')
      .select('*, night_players(player_id, brings_balls, brings_drinks), sets(*)')
      .order('starts_at')
      .then(({ data, error }) => {
        if (error) console.error('failed to load game nights', error)
        else setNights((data ?? []).map(toNight))
        setNightsLoaded(true)
      })
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  // Every table is closed to signed-out clients, so nothing loads or
  // subscribes until there is a session, and signing out clears it all.
  useEffect(() => {
    if (!userId) {
      setPlayers([])
      setRosterLoaded(false)
      return
    }
    loadRoster()

    const channel = supabase
      .channel('players-changes')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'players' }, (payload) => {
        setPlayers((prev) =>
          prev.some((p) => p.id === payload.new.id)
            ? prev
            : [...prev, payload.new].sort((a, b) => a.sort_order - b.sort_order),
        )
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'players' }, (payload) => {
        // A player who was just let in shows up as an update of a row we
        // couldn't see before, so add it if it's new.
        setPlayers((prev) =>
          prev.some((p) => p.id === payload.new.id)
            ? prev.map((p) => (p.id === payload.new.id ? payload.new : p))
            : [...prev, payload.new].sort((a, b) => a.sort_order - b.sort_order),
        )
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId])

  useEffect(() => {
    if (!userId) {
      setNights([])
      setNightsLoaded(false)
      return
    }
    loadNights()

    const channel = supabase
      .channel('nights-changes')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'game_nights' }, (payload) => {
        setNights((prev) =>
          prev.some((n) => n.id === payload.new.id) ? prev : [...prev, toNight(payload.new)],
        )
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'night_players' }, (payload) => {
        setNights((prev) => addJoin(prev, payload.new.night_id, payload.new.player_id))
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'night_players' }, (payload) => {
        setNights((prev) =>
          setBringing(prev, payload.new.night_id, payload.new.player_id, {
            balls: !!payload.new.brings_balls,
            drinks: !!payload.new.brings_drinks,
          }),
        )
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'night_players' }, (payload) => {
        setNights((prev) => removeJoin(prev, payload.old.night_id, payload.old.player_id))
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_nights' }, (payload) => {
        setNights((prev) =>
          prev.map((n) =>
            n.id === payload.new.id
              ? {
                  ...n,
                  starts_at: payload.new.starts_at,
                  ends_at: payload.new.ends_at,
                  schedule: payload.new.schedule ?? null,
                  status: payload.new.status,
                  at_cronos: payload.new.at_cronos ?? true,
                  court_booked: payload.new.court_booked ?? false,
                  moved_from_start: payload.new.moved_from_start ?? null,
                  moved_from_end: payload.new.moved_from_end ?? null,
                }
              : n,
          ),
        )
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'game_nights' }, (payload) => {
        setNights((prev) => prev.filter((n) => n.id !== payload.old.id))
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sets' }, (payload) => {
        setNights((prev) => addSet(prev, payload.new.night_id, toSet(payload.new)))
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'sets' }, (payload) => {
        setNights((prev) => removeSet(prev, payload.old.night_id, payload.old.id))
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId])

  function loadBookings() {
    supabase
      .from('court_bookings')
      .select('*')
      .order('requested_at')
      .then(({ data, error }) => {
        if (error) console.error('failed to load court bookings', error)
        else setBookings(data ?? [])
      })
    supabase
      .from('court_availability')
      .select('updated_at, options, days')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) console.error('failed to load court availability', error)
        else setAvailability(data ?? null)
      })
  }

  useEffect(() => {
    if (!userId) {
      setBookings([])
      setAvailability(null)
      return
    }
    loadBookings()

    const upsert = (row) =>
      setBookings((prev) => (prev.some((b) => b.id === row.id) ? prev.map((b) => (b.id === row.id ? row : b)) : [...prev, row]))
    const channel = supabase
      .channel('court-bookings-changes')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'court_bookings' }, (payload) => upsert(payload.new))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'court_bookings' }, (payload) => upsert(payload.new))
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId])

  useEffect(() => {
    watchForUpdates(() => setUpdateAvailable(true))
  }, [])

  // Nights are only readable once the admin has let you in; load them the
  // moment that happens instead of waiting for the next app refresh.
  const myRow = userId ? players.find((p) => p.user_id === userId) : undefined
  const myApproval = myRow === undefined ? undefined : myRow.approved === true
  const lastApproval = useRef(undefined)
  useEffect(() => {
    if (lastApproval.current === false && myApproval === true) {
      loadNights()
      loadBookings()
    }
    lastApproval.current = myApproval
  }, [myApproval])

  // iOS suspends the PWA's realtime socket while backgrounded and missed
  // events are never replayed, so the state on screen goes stale. Refetch
  // everything whenever the app returns to the foreground.
  useEffect(() => {
    function handleVisible() {
      if (document.visibilityState !== 'visible') return
      if (userId) {
        loadRoster()
        loadNights()
        loadBookings()
      }
      checkForUpdate()
    }
    document.addEventListener('visibilitychange', handleVisible)
    return () => document.removeEventListener('visibilitychange', handleVisible)
  }, [userId])

  const me = userId ? (players.find((p) => p.user_id === userId) ?? null) : null
  const playerId = me?.id ?? null
  const admin = isAdmin(me)
  // Accounts waiting for the admin aren't players yet: only the admin can see
  // them, and they stay out of the roster, rankings and ticker.
  const roster = players.filter((p) => p.approved)
  const waiting = admin ? players.filter((p) => !p.approved) : []
  const upcomingNights = nights.filter((n) => isUpcomingNight(n))
  const pendingNights = nights.filter((n) => isPendingNight(n))
  const sortedNights = [...upcomingNights].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))
  // The home card is the next game that's actually on: one with a booked court.
  const bookedUpcoming = upcomingNights.filter((n) => isBookedNight(n, bookingForNight(bookings, n.id)))
  const nextNight = soonestNight(bookedUpcoming)
  const nextCourt = nextNight ? (bookingForNight(bookings, nextNight.id)?.court ?? null) : null
  const finishedNightsChronological = [...nights]
    .filter((n) => n.status === 'finished')
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))
  const finishedSets = finishedNightsChronological.flatMap((n) => n.sets)
  const ratings = computeRatings(finishedSets)
  const rankings = computeRankings(finishedSets, roster.map((p) => p.id))
  const history = [...finishedNightsChronological].reverse()
  const tickerItems = buildTickerItems(rankings, roster, nextNight)

  async function handleJoin(nightId) {
    if (!playerId) return
    const { error } = await supabase.from('night_players').insert({ night_id: nightId, player_id: playerId })
    if (error) {
      console.error('failed to join night', error)
      return
    }
    setNights((prev) => addJoin(prev, nightId, playerId))
  }

  async function handleLeave(nightId) {
    if (!playerId) return
    const { error } = await supabase
      .from('night_players')
      .delete()
      .eq('night_id', nightId)
      .eq('player_id', playerId)
    if (error) {
      console.error('failed to leave night', error)
      return
    }
    setNights((prev) => removeJoin(prev, nightId, playerId))
  }

  async function handleShuffle(night) {
    const schedule = generateSchedule([...night.playerIds])
    setNights((prev) => prev.map((n) => (n.id === night.id ? { ...n, schedule } : n)))
    setShuffleToken((prev) => ({ nightId: night.id, token: (prev?.token ?? 0) + 1 }))
    const { error } = await supabase.from('game_nights').update({ schedule }).eq('id', night.id)
    if (error) console.error('failed to shuffle night', error)
  }

  // Every game is at Cronos (at_cronos stays true in the database).
  async function handlePlan(startsAt, endsAt) {
    const { data, error } = await supabase
      .from('game_nights')
      .insert({
        starts_at: startsAt.toISOString(),
        ends_at: endsAt?.toISOString() ?? null,
        created_by: playerId,
      })
      .select()
      .single()
    if (error) {
      console.error('failed to plan game night', error)
      return
    }
    setNights((prev) => (prev.some((n) => n.id === data.id) ? prev : [...prev, toNight(data)]))
    if (playerId) {
      setNights((prev) => addJoin(prev, data.id, playerId))
      const { error: joinError } = await supabase
        .from('night_players')
        .insert({ night_id: data.id, player_id: playerId })
      if (joinError) console.error('failed to join own game night', joinError)
    }
  }

  async function handleLogSet(nightId, setIndex, teamA, teamB, scoreA, scoreB) {
    const { data, error } = await supabase
      .from('sets')
      .insert({ night_id: nightId, set_index: setIndex, team_a: teamA, team_b: teamB, score_a: scoreA, score_b: scoreB })
      .select()
      .single()
    if (error) {
      console.error('failed to log set', error)
      return false
    }
    setNights((prev) => addSet(prev, nightId, toSet(data)))
    return true
  }

  async function handleDeleteSet(nightId, setId) {
    const { error } = await supabase.from('sets').delete().eq('id', setId)
    if (error) {
      console.error('failed to delete set', error)
      return
    }
    setNights((prev) => removeSet(prev, nightId, setId))
  }

  async function handleFinishNight(nightId) {
    const { error } = await supabase.from('game_nights').update({ status: 'finished' }).eq('id', nightId)
    if (error) {
      console.error('failed to finish night', error)
      return
    }
    setNights((prev) => prev.map((n) => (n.id === nightId ? { ...n, status: 'finished' } : n)))
  }

  // Both toggles update the screen straight away and roll back if the
  // database refuses, so tapping feels instant on a slow connection.
  async function handleToggleBringing(nightId, item, value) {
    if (!playerId) return
    const night = nights.find((n) => n.id === nightId)
    const before = night?.bringing.get(playerId) ?? NOTHING_BROUGHT
    setNights((prev) => setBringing(prev, nightId, playerId, { ...before, [item]: value }))
    const column = item === 'balls' ? 'brings_balls' : 'brings_drinks'
    const { error } = await supabase
      .from('night_players')
      .update({ [column]: value })
      .eq('night_id', nightId)
      .eq('player_id', playerId)
    if (error) {
      console.error(`failed to update ${item}`, error)
      setNights((prev) => setBringing(prev, nightId, playerId, before))
    }
  }

  async function handleEditTime(nightId, startsAt, endsAt) {
    const { error } = await supabase
      .from('game_nights')
      .update({ starts_at: startsAt.toISOString(), ends_at: endsAt?.toISOString() ?? null })
      .eq('id', nightId)
    if (error) {
      console.error('failed to edit game night time', error)
      return false
    }
    setNights((prev) =>
      prev.map((n) =>
        n.id === nightId ? { ...n, starts_at: startsAt.toISOString(), ends_at: endsAt?.toISOString() ?? null } : n,
      ),
    )
    return true
  }

  async function handleDeleteNight(nightId) {
    const { error } = await supabase.from('game_nights').delete().eq('id', nightId)
    if (error) {
      console.error('failed to delete game night', error)
      return
    }
    setNights((prev) => prev.filter((n) => n.id !== nightId))
  }

  // Admin-only backfill: creates a finished night directly, skipping the
  // normal plan → join → schedule flow entirely.
  async function handleAddHistory(startsAt, sets) {
    const { data: night, error } = await supabase
      .from('game_nights')
      .insert({ starts_at: startsAt.toISOString(), status: 'finished', created_by: playerId })
      .select()
      .single()
    if (error) {
      console.error('failed to backfill game night', error)
      return false
    }
    setNights((prev) => (prev.some((n) => n.id === night.id) ? prev : [...prev, toNight(night)]))

    const rows = sets.map((s, i) => ({
      night_id: night.id,
      set_index: i,
      team_a: s.teamA,
      team_b: s.teamB,
      score_a: s.scoreA,
      score_b: s.scoreB,
    }))
    const { data: setRows, error: setsError } = await supabase.from('sets').insert(rows).select()
    if (setsError) {
      console.error('failed to backfill sets', setsError)
      return false
    }
    setNights((prev) => setRows.reduce((acc, row) => addSet(acc, night.id, toSet(row)), prev))
    return true
  }

  // The five views are display-toggled siblings of one scrolling document, so
  // the window's scroll position would otherwise carry over between tabs and
  // drop you mid-screen. Every screen change starts at the top.
  function handleNavChange(next) {
    setView(next)
    window.scrollTo(0, 0)
  }

  function handlePwaContinue() {
    markOnboardingSeen()
    setPwaHintSeen(true)
  }

  async function handleSignIn() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    if (error) {
      console.error('failed to start Google sign-in', error)
      return false
    }
    return true
  }

  // First login only: the account has no player yet. Returns 'ok', 'taken'
  // (username in use) or 'error'.
  async function handleCreatePlayer(name) {
    const { data, error } = await supabase.rpc('create_player', { p_name: name })
    if (error) {
      if (error.code === '23505') return 'taken'
      console.error('failed to create player', error)
      return 'error'
    }
    setPlayers((prev) =>
      prev.some((p) => p.id === data.id) ? prev : [...prev, data].sort((a, b) => a.sort_order - b.sort_order),
    )
    // Nights are only readable once you have a player, so the earlier load
    // came back empty.
    loadNights()
    return 'ok'
  }

  // BOOK / CANCEL return true, or a short message to show under the night.
  async function handleBook(nightId) {
    const { data, error } = await supabase.rpc('request_court_booking', { p_night_id: nightId })
    if (error) {
      console.error('failed to request a court booking', error)
      return error.message?.toUpperCase() ?? false
    }
    setBookings((prev) => (prev.some((b) => b.id === data.id) ? prev : [...prev, data]))
    return true
  }

  async function handleCancelBooking(bookingId) {
    const { data, error } = await supabase.rpc('cancel_court_booking', { p_booking_id: bookingId })
    if (error) {
      console.error('failed to cancel a court booking', error)
      return error.message?.toUpperCase() ?? false
    }
    setBookings((prev) => prev.map((b) => (b.id === data.id ? data : b)))
    return true
  }

  async function handleSetCanBook(id, canBook) {
    const { error } = await supabase.rpc('set_player_can_book', { p_player_id: id, p_can_book: canBook })
    if (error) {
      console.error('failed to change booking rights', error)
      return false
    }
    setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, can_book: canBook } : p)))
    return true
  }

  async function handleApprovePlayer(id) {
    const { error } = await supabase.rpc('approve_player', { p_player_id: id })
    if (error) {
      console.error('failed to approve player', error)
      return false
    }
    setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, approved: true } : p)))
    return true
  }

  async function handleDeclinePlayer(id) {
    const { error } = await supabase.rpc('decline_player', { p_player_id: id })
    if (error) {
      console.error('failed to decline player', error)
      return false
    }
    setPlayers((prev) => prev.filter((p) => p.id !== id))
    return true
  }

  async function handleSignOut() {
    // This device shouldn't keep getting the signed-out player's pushes.
    try {
      await unsubscribeFromPush()
    } catch (err) {
      console.error('failed to remove push subscription on sign-out', err)
    }
    const { error } = await supabase.auth.signOut()
    if (error) console.error('failed to sign out', error)
    setView('home')
  }

  async function handleRename(name) {
    const { error } = await supabase.from('players').update({ name }).eq('id', me.id)
    if (error) return false
    setPlayers((prev) => prev.map((p) => (p.id === me.id ? { ...p, name } : p)))
    return true
  }

  async function handleAvatarChange(avatar) {
    const { error } = await supabase.from('players').update({ avatar }).eq('id', me.id)
    if (error) {
      console.error('failed to save avatar', error)
      return false
    }
    setPlayers((prev) => prev.map((p) => (p.id === me.id ? { ...p, avatar } : p)))
    return true
  }

  const onboardingStage = !started
    ? null
    : !pwaHintSeen
      ? 'pwa'
      : session === null
        ? 'signin'
        : session && rosterLoaded && !me
          ? 'create'
          : me && !me.approved
            ? 'waiting'
            : null

  const VIEWS = {
    home: (
      <>
        {nextNight ? (
          <NextGame
            night={nextNight}
            court={nextCourt}
            players={roster}
            ratings={ratings}
            onShuffle={handleShuffle}
            shuffleToken={shuffleToken?.nightId === nextNight.id ? shuffleToken.token : null}
          />
        ) : (
          <EmptyView title="NO COURT BOOKED YET" note="plan a game in the matches tab" />
        )}
        {rankings.length > 0 && <Ranking rankings={rankings} players={roster} />}
      </>
    ),
    matches: (
      <Matches
        nights={sortedNights}
        history={history}
        players={roster}
        me={me}
        isAdmin={admin}
        onJoin={handleJoin}
        onLeave={handleLeave}
        onPlan={handlePlan}
        onDeleteNight={handleDeleteNight}
        onAddHistory={handleAddHistory}
        onEditTime={handleEditTime}
        onToggleBringing={handleToggleBringing}
        bookings={bookings}
        availability={availability}
        onBook={handleBook}
        onCancelBooking={handleCancelBooking}
      />
    ),
    log: (
      <Log
        nights={pendingNights}
        allNights={nights}
        players={roster}
        me={me}
        isAdmin={admin}
        onLogSet={handleLogSet}
        onDeleteSet={handleDeleteSet}
        onFinishNight={handleFinishNight}
        onDeleteNight={handleDeleteNight}
      />
    ),
    stats:
      finishedSets.length > 0 ? (
        <Stats sets={finishedSets} players={roster} rankings={rankings} />
      ) : (
        <EmptyView title="NO STATS YET" note="play a few sets to unlock rankings" />
      ),
    account: (
      <Account
        me={me}
        email={session?.user?.email}
        waiting={waiting}
        roster={admin ? roster : []}
        onSetCanBook={handleSetCanBook}
        onApprovePlayer={handleApprovePlayer}
        onDeclinePlayer={handleDeclinePlayer}
        onRename={handleRename}
        onAvatarChange={handleAvatarChange}
        onSignOut={handleSignOut}
      />
    ),
  }

  return (
    <>
      {!started && <Splash onStart={() => setStarted(true)} />}
      <div className="phone">
        <div className="stars s1"></div>
        <div className="stars s2"></div>
        <Header />
        <Ticker items={tickerItems} />
        {onboardingStage && (
          <Onboarding
            stage={onboardingStage}
            onPwaContinue={handlePwaContinue}
            onSignIn={handleSignIn}
            onCreatePlayer={handleCreatePlayer}
            onCheckAgain={loadRoster}
            onSignOut={handleSignOut}
          />
        )}
        {loaded &&
          me?.approved &&
          Object.entries(VIEWS).map(([id, content]) => (
            <div key={id} className={`view ${view === id ? 'on' : ''}`}>
              {content}
            </div>
          ))}
        {updateAvailable && <UpdateToast onRefresh={() => window.location.reload()} />}
        <BottomNav active={view} onChange={handleNavChange} />
      </div>
    </>
  )
}
