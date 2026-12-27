import { useEffect, useRef, useState } from 'react'
import Splash from './components/Splash.jsx'
import Header, { Ticker } from './components/Header.jsx'
import BottomNav from './components/BottomNav.jsx'
import EmptyView from './components/EmptyView.jsx'
import Onboarding from './components/Onboarding.jsx'
import Account from './components/Account.jsx'
import NextGame from './components/NextGame.jsx'
import Tour from './components/Tour.jsx'
import { PushPrompt } from './components/Notifications.jsx'
import Matches from './components/Matches.jsx'
import PlanGame from './components/PlanGame.jsx'
import Scores from './components/Scores.jsx'
import Ranking from './components/Ranking.jsx'
import Stats from './components/Stats.jsx'
import UpdateToast from './components/UpdateToast.jsx'
import { supabase } from './lib/supabaseClient.js'
import { bookingForNight, isBookedNight } from './lib/booking.js'
import { splitVotes } from './lib/votes.js'
import { hasSeenOnboarding, hasSeenTour, markOnboardingSeen, markTourSeen } from './lib/identity.js'
import { unsubscribeFromPush } from './lib/push.js'
import { usePush } from './lib/usePush.js'
import { canScoreNight, isAdmin, isNightToScore, isUpcomingNight, soonestNight } from './lib/nights.js'
import {
  NOTHING_BROUGHT,
  addJoin,
  addNight,
  addSet,
  nightFields,
  patchNight,
  removeJoin,
  removeSet,
  setBringing,
  toBringing,
  toNight,
  toSet,
} from './lib/nightState.js'
import { checkForUpdate, watchForUpdates } from './lib/swUpdate.js'
import { buildTickerItems, computeRankings, weeksInARow } from './lib/stats.js'

const bySortOrder = (a, b) => a.sort_order - b.sort_order

function upsertPlayer(players, row) {
  return players.some((p) => p.id === row.id)
    ? players.map((p) => (p.id === row.id ? row : p))
    : [...players, row].sort(bySortOrder)
}

export default function App() {
  const [started, setStarted] = useState(false)
  const [view, setView] = useState('home')
  // The game you just planned, for as long as you stay on the matches tab.
  const [justPlannedId, setJustPlannedId] = useState(null)
  // Whose page the stats tab shows; null is your own.
  const [statsPlayerId, setStatsPlayerId] = useState(null)
  const [players, setPlayers] = useState([])
  const [nights, setNights] = useState([])
  // Court bookings (one row per BOOK) and the booking agent's latest
  // snapshot of when a court is free. Both are only readable once let in.
  const [bookings, setBookings] = useState([])
  const [availability, setAvailability] = useState(null)
  // undefined while Supabase restores the session (or finishes the Google
  // redirect), then the session or null.
  const [session, setSession] = useState(undefined)
  const userId = session?.user?.id ?? null
  const [pwaHintSeen, setPwaHintSeen] = useState(() => hasSeenOnboarding())
  const [tourOpen, setTourOpen] = useState(() => !hasSeenTour())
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
        setPlayers((prev) => upsertPlayer(prev, payload.new))
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'players' }, (payload) => {
        // A player who was just let in shows up as an update of a row we
        // couldn't see before, so add it if it's new.
        setPlayers((prev) => upsertPlayer(prev, payload.new))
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
        setNights((prev) => addNight(prev, toNight(payload.new)))
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'night_players' }, (payload) => {
        setNights((prev) => addJoin(prev, payload.new.night_id, payload.new.player_id))
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'night_players' }, (payload) => {
        setNights((prev) => setBringing(prev, payload.new.night_id, payload.new.player_id, toBringing(payload.new)))
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'night_players' }, (payload) => {
        setNights((prev) => removeJoin(prev, payload.old.night_id, payload.old.player_id))
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_nights' }, (payload) => {
        setNights((prev) => patchNight(prev, payload.new.id, nightFields(payload.new)))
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
      .select('updated_at, days')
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
  const push = usePush(playerId)
  const admin = isAdmin(me)
  // Accounts waiting for the admin aren't players yet: only the admin can see
  // them, and they stay out of the roster, rankings and ticker.
  const roster = players.filter((p) => p.approved)
  const waiting = admin ? players.filter((p) => !p.approved) : []
  const { games, votes } = splitVotes(nights, bookings)
  const openVotes = votes
    .map((v) => ({ ...v, nights: v.nights.filter((n) => isUpcomingNight(n)) }))
    .filter((v) => v.nights.length > 0)
  const upcomingNights = games.filter((n) => isUpcomingNight(n))
  const nightsToScore = [...games, ...votes.flatMap((v) => v.nights)].filter((n) => isNightToScore(n))
  const sortedNights = [...upcomingNights].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))
  // The home card is the next game that's actually on: one with a booked court.
  const isBooked = (n) => isBookedNight(n, bookingForNight(bookings, n.id))
  const bookedUpcoming = sortedNights.filter(isBooked)
  // Every game without a court yet, with its possible times: one, or several
  // for an open vote.
  const plannedGames = [
    ...sortedNights.filter((n) => !isBooked(n)).map((n) => ({ id: n.id, nights: [n] })),
    ...openVotes,
  ].sort((a, b) => new Date(a.nights[0].starts_at) - new Date(b.nights[0].starts_at))
  const nextNight = soonestNight(bookedUpcoming)
  const nextCourt = nextNight ? (bookingForNight(bookings, nextNight.id)?.court ?? null) : null
  const finishedNightsChronological = [...nights]
    .filter((n) => n.status === 'finished')
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))
  const finishedSets = finishedNightsChronological.flatMap((n) => n.sets)
  const rankings = computeRankings(finishedSets, roster.map((p) => p.id))
  const history = [...finishedNightsChronological].reverse()
  const weekRun = weeksInARow(finishedNightsChronological)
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

  // Plans a game with one or more possible times ([{ startsAt, endsAt }]). The
  // planner can make all of them, and is taken to the new game. Returns whether
  // it was planned.
  async function handlePlan(times) {
    const id = times.length > 1 ? await proposeTimes(times) : await planNight(times[0])
    if (!id) return false
    setJustPlannedId(id)
    setView('matches')
    return true
  }

  // One time: a night of its own. Returns its id, or null when it failed.
  async function planNight({ startsAt, endsAt }) {
    const { data, error } = await supabase
      .from('game_nights')
      .insert({ starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), created_by: playerId })
      .select()
      .single()
    if (error) {
      console.error('failed to plan game night', error)
      return null
    }
    setNights((prev) => addNight(prev, toNight(data)))
    if (playerId) {
      setNights((prev) => addJoin(prev, data.id, playerId))
      const { error: joinError } = await supabase
        .from('night_players')
        .insert({ night_id: data.id, player_id: playerId })
      if (joinError) console.error('failed to join own game night', joinError)
    }
    return data.id
  }

  // Several times: the database creates and joins them in one go. Returns the
  // vote's id, or null when it failed.
  async function proposeTimes(times) {
    const { data, error } = await supabase.rpc('propose_times', {
      p_times: times.map((t) => ({ starts_at: t.startsAt.toISOString(), ends_at: t.endsAt.toISOString() })),
    })
    if (error) {
      console.error('failed to propose times', error)
      return null
    }
    setNights((prev) => data.reduce((acc, row) => addJoin(addNight(acc, toNight(row)), row.id, playerId), prev))
    return data[0].vote_id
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
    setNights((prev) => patchNight(prev, nightId, { status: 'finished' }))
  }

  // Updates the screen straight away and rolls back if the database refuses,
  // so tapping feels instant on a slow connection.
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
    const times = { starts_at: startsAt.toISOString(), ends_at: endsAt?.toISOString() ?? null }
    const { error } = await supabase.from('game_nights').update(times).eq('id', nightId)
    if (error) {
      console.error('failed to edit game night time', error)
      return false
    }
    setNights((prev) => patchNight(prev, nightId, times))
    return true
  }

  async function handleDeleteNight(nightId) {
    // A vote goes as a whole: deleting only the time that won would bring the
    // others back.
    const voteId = nights.find((n) => n.id === nightId)?.vote_id
    const [column, value] = voteId ? ['vote_id', voteId] : ['id', nightId]
    const { error } = await supabase.from('game_nights').delete().eq(column, value)
    if (error) {
      console.error('failed to delete game night', error)
      return
    }
    setNights((prev) => prev.filter((n) => n[column] !== value))
  }

  // Admin-only backfill: creates a finished night directly, skipping the
  // normal plan → join flow entirely.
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
    setNights((prev) => addNight(prev, toNight(night)))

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

  // The views are display-toggled siblings of one scrolling document, so
  // the window's scroll position would otherwise carry over between tabs and
  // drop you mid-screen. Every screen change starts at the top.
  function handleNavChange(next) {
    setView(next)
    setJustPlannedId(null)
    setStatsPlayerId(null)
    window.scrollTo(0, 0)
  }

  function handleOpenPlayer(id) {
    handleNavChange('stats')
    setStatsPlayerId(id)
  }

  function handleTourClose() {
    markTourSeen()
    setTourOpen(false)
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
    setPlayers((prev) => upsertPlayer(prev, data))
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

  // Past the splash and the sign-in steps, with everything on screen.
  const inApp = !onboardingStage && started && loaded && me?.approved === true

  const VIEWS = {
    home: (
      <>
        <PushPrompt push={push} />
        {nextNight ? (
          <NextGame
            night={nextNight}
            court={nextCourt}
            players={roster}
          />
        ) : (
          <EmptyView title="NO COURT BOOKED YET">
            <button className="shuf" onClick={() => handleNavChange('plan')}>PLAN A GAME</button>
          </EmptyView>
        )}
        {weekRun >= 2 && <div className="weekrun p2">★ {weekRun} WEEKS IN A ROW ★</div>}
        {rankings.length > 0 && <Ranking rankings={rankings} players={roster} onOpenPlayer={handleOpenPlayer} />}
      </>
    ),
    matches: (
      <>
        <Scores
          nights={nightsToScore}
          allNights={nights}
          players={roster}
          me={me}
          isAdmin={admin}
          onLogSet={handleLogSet}
          onDeleteSet={handleDeleteSet}
          onFinishNight={handleFinishNight}
          onDeleteNight={handleDeleteNight}
        />
        <Matches
          booked={bookedUpcoming}
          planned={plannedGames}
          history={history}
          players={roster}
          me={me}
          isAdmin={admin}
          onJoin={handleJoin}
          onLeave={handleLeave}
          justPlannedId={justPlannedId}
          onDeleteNight={handleDeleteNight}
          onAddHistory={handleAddHistory}
          onEditTime={handleEditTime}
          onToggleBringing={handleToggleBringing}
          bookings={bookings}
          availability={availability}
          onBook={handleBook}
          onCancelBooking={handleCancelBooking}
        />
      </>
    ),
    plan: (
      <PlanGame
        nights={[...sortedNights, ...openVotes.flatMap((v) => v.nights)]}
        bookings={bookings}
        availability={availability}
        onPlan={handlePlan}
      />
    ),
    stats:
      finishedSets.length > 0 ? (
        <Stats
          sets={finishedSets}
          players={roster}
          rankings={rankings}
          playerId={statsPlayerId ?? playerId}
          me={me}
          onSelect={handleOpenPlayer}
        />
      ) : (
        <EmptyView title="NO STATS YET" note="play a few sets to unlock rankings" />
      ),
    account: (
      <Account
        me={me}
        email={session?.user?.email}
        waiting={waiting}
        roster={admin ? roster : []}
        push={push}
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
        <Header onHelp={inApp ? () => setTourOpen(true) : null} />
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
        {inApp && tourOpen && <Tour push={push} onClose={handleTourClose} />}
        {loaded &&
          me?.approved &&
          Object.entries(VIEWS).map(([id, content]) => (
            <div key={id} className={`view ${view === id ? 'on' : ''}`}>
              {content}
            </div>
          ))}
        {updateAvailable && <UpdateToast onRefresh={() => window.location.reload()} />}
        <BottomNav
          active={view}
          badges={{ matches: nightsToScore.filter((n) => canScoreNight(n, me)).length }}
          onChange={handleNavChange}
        />
      </div>
    </>
  )
}
