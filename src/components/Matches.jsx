import { useState } from 'react'
import PlayerChip from './PlayerChip.jsx'
import NightExtras from './NightExtras.jsx'
import CourtBooking from './CourtBooking.jsx'
import PlanGame from './PlanGame.jsx'
import { bookingForNight } from '../lib/booking.js'
import AdminHistory from './AdminHistory.jsx'
import {
  NIGHT_CAP,
  canManageNight,
  combineDateAndTime,
  formatNightWhen,
  isFull,
  joinedPlayers,
  playerName,
} from '../lib/nights.js'
import { downloadNightIcs } from '../lib/calendar.js'

function teamNames(players, ids) {
  return ids.map((id) => playerName(players, id)).join('+')
}

function MatchLine({ set, players }) {
  const aWon = set.score_a > set.score_b
  return (
    <div className="match">
      <span>
        <span className={aWon ? 'w' : ''}>{teamNames(players, set.team_a)}</span> vs{' '}
        <span className={aWon ? '' : 'w'}>{teamNames(players, set.team_b)}</span>
      </span>
      <span className="sc">
        {set.score_a}-{set.score_b}
      </span>
    </div>
  )
}

function NightHistory({ night, players, isAdmin, onDeleteNight }) {
  return (
    <div className="night">
      <div className="nh">
        <span className="d p2">{formatNightWhen(night.starts_at).split(' · ')[0]}</span>
        <span className="c">{night.sets.length} SETS</span>
      </div>
      {night.sets.map((set) => (
        <MatchLine key={set.id} set={set} players={players} />
      ))}
      {isAdmin && (
        <div className="loggedset">
          <span>ADMIN</span>
          <button type="button" className="xdel" onClick={() => onDeleteNight(night.id)}>
            DELETE NIGHT
          </button>
        </div>
      )}
    </div>
  )
}

// datetime-local wants "YYYY-MM-DDTHH:mm" in local time, not UTC; split it
// into the separate date and time boxes the plan-a-game form already uses.
function toLocalDateAndTime(isoOrDate) {
  const date = new Date(isoOrDate)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  const [day, time] = date.toISOString().slice(0, 16).split('T')
  return [day, time]
}

function EditTime({ night, onEditTime, onClose }) {
  const [startDate, startTime] = toLocalDateAndTime(night.starts_at)
  const [, endTime] = toLocalDateAndTime(night.ends_at ?? night.starts_at)
  const [time, setTime] = useState(startTime)
  const [endTimeValue, setEndTimeValue] = useState(endTime)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    const start = combineDateAndTime(new Date(`${startDate}T00:00`), time)
    const end = combineDateAndTime(new Date(`${startDate}T00:00`), endTimeValue)
    if (end <= start) end.setDate(end.getDate() + 1)
    setSaving(true)
    const ok = await onEditTime(night.id, start, end)
    setSaving(false)
    if (!ok) {
      setMessage('FAILED TO SAVE — TRY AGAIN')
      return
    }
    onClose()
  }

  return (
    <div className="loggedset" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
      <div className="hint">TIME:</div>
      <div className="timerow">
        <input
          type="time"
          className="pxinput p2"
          step={1800}
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
        <span className="timesep p2">TO</span>
        <input
          type="time"
          className="pxinput p2"
          step={1800}
          value={endTimeValue}
          onChange={(e) => setEndTimeValue(e.target.value)}
        />
      </div>
      <button className="shuf ghost" type="button" onClick={handleSave} disabled={saving}>
        SAVE TIME
      </button>
      <button className="shuf ghost" type="button" onClick={onClose}>
        CANCEL
      </button>
      <div className="note">{message}</div>
    </div>
  )
}

function GameCard({ night, players, me, booking, availability, onJoin, onLeave, onDeleteNight, onEditTime, onToggleCourtBooked, onToggleBringing, onBook, onCancelBooking }) {
  const joined = joinedPlayers(night, players)
  const full = isFull(joined.length)
  const mine = night.playerIds.has(me.id)
  const canManage = canManageNight(night, me)
  const [editing, setEditing] = useState(false)

  return (
    <div className="game">
      <div className="when">
        <span className="d p2">{formatNightWhen(night.starts_at, night.ends_at)}</span>
        {full ? <span className="fullb p2">FULL</span> : <span className="c p2">{joined.length}/{NIGHT_CAP}</span>}
      </div>
      <div className="avs">
        {joined.map((p) => (
          <PlayerChip key={p.id} player={p} />
        ))}
      </div>
      <NightExtras
        night={night}
        players={players}
        me={me}
        onToggleCourtBooked={onToggleCourtBooked}
        onToggleBringing={onToggleBringing}
      />
      <CourtBooking
        night={night}
        booking={booking}
        me={me}
        availability={availability}
        onBook={onBook}
        onCancelBooking={onCancelBooking}
      />
      <div className="btnrow">
        <button
          className={`joinbtn ${mine ? 'leave' : ''}`}
          disabled={!mine && full}
          onClick={() => (mine ? onLeave(night.id) : onJoin(night.id))}
        >
          {mine ? 'LEAVE' : full ? 'FULL' : 'JOIN'}
        </button>
        <button
          type="button"
          className="calbtn"
          onClick={() => downloadNightIcs(night, joined.map((p) => p.name))}
        >
          +CAL
        </button>
      </div>
      {canManage && editing && (
        <EditTime night={night} onEditTime={onEditTime} onClose={() => setEditing(false)} />
      )}
      {canManage && !editing && (
        <div className="loggedset">
          <span>{night.created_by === me.id ? 'YOUR GAME' : 'ADMIN'}</span>
          <button type="button" className="xdel" onClick={() => setEditing(true)}>
            EDIT TIME
          </button>
          <button type="button" className="xdel" onClick={() => onDeleteNight(night.id)}>
            DELETE GAME
          </button>
        </div>
      )}
    </div>
  )
}

export default function Matches({ nights, history, players, me, isAdmin, bookings = [], availability = null, onJoin, onLeave, onPlan, onDeleteNight, onAddHistory, onEditTime, onToggleCourtBooked, onToggleBringing, onBook, onCancelBooking }) {
  if (!me) return null

  return (
    <>
      <section>
        <h2 className="p2">UPCOMING</h2>
        {nights.length === 0 ? (
          <div className="note">no games planned yet</div>
        ) : (
          nights.map((night) => (
            <GameCard
              key={night.id}
              night={night}
              players={players}
              me={me}
              booking={bookingForNight(bookings, night.id)}
              availability={availability}
              onBook={onBook}
              onCancelBooking={onCancelBooking}
              onJoin={onJoin}
              onLeave={onLeave}
              onDeleteNight={onDeleteNight}
              onEditTime={onEditTime}
              onToggleCourtBooked={onToggleCourtBooked}
              onToggleBringing={onToggleBringing}
            />
          ))
        )}
      </section>

      <PlanGame nights={nights} bookings={bookings} availability={availability} onPlan={onPlan} />

      <section>
        <h2 className="p2">HISTORY</h2>
        {isAdmin && <AdminHistory players={players} onAddHistory={onAddHistory} />}
        {history.length === 0 ? (
          <div className="note">no games played yet</div>
        ) : (
          history.map((night) => (
            <NightHistory key={night.id} night={night} players={players} isAdmin={isAdmin} onDeleteNight={onDeleteNight} />
          ))
        )}
      </section>
    </>
  )
}

