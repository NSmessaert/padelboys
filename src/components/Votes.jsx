import { useEffect, useRef, useState } from 'react'
import Avatar from './Avatar.jsx'
import MoreMenu from './MoreMenu.jsx'
import { bookAction, bookableFrom, bookingForNight, isBookableYet, slotFreeCourts } from '../lib/booking.js'
import { formatDay } from '../lib/dates.js'
import { NIGHT_CAP, canManageNight, formatNightWhen, isFull, joinedPlayers, playerName } from '../lib/nights.js'

const FREE_TEXT = ['no court free the whole time', '1 court free', 'both courts free']

function courtText(night, booking, availability) {
  if (booking?.status === 'failed') {
    return { bad: true, text: `booking failed${booking.message ? `: ${booking.message.toLowerCase()}` : ''}` }
  }
  if (!isBookableYet(night.starts_at)) return { text: `bookable from ${formatDay(bookableFrom(night.starts_at))}` }
  const free = slotFreeCourts(night.starts_at, night.ends_at, availability)
  return free == null ? { text: 'no court info yet' } : { bad: free === 0, text: FREE_TEXT[free] }
}

function VoteTime({ night, booking, players, me, availability, onJoin, onLeave, onBook }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const joined = joinedPlayers(night, players)
  const mine = night.playerIds.has(me.id)
  const full = isFull(joined.length)
  const court = courtText(night, booking, availability)
  const canBook = me.can_book === true && ['book', 'early'].includes(bookAction(night, booking))

  async function handleBook() {
    setBusy(true)
    setError('')
    const result = await onBook(night.id)
    if (result !== true) setError(result || 'SOMETHING WENT WRONG')
    setBusy(false)
  }

  return (
    <div className="votetime">
      <div>
        <div className="t p2">{formatNightWhen(night.starts_at, night.ends_at)}</div>
        <div className={`sub ${court.bad ? 'bad' : ''}`}>{court.text}</div>
        <div className="who" aria-label={joined.map((p) => p.name).join(', ')}>
          {joined.map((p) => (
            <Avatar key={p.id} player={p} className="sm" />
          ))}
          <span className={`n p2 ${joined.length === NIGHT_CAP - 1 ? 'hot' : ''}`}>{joined.length}/{NIGHT_CAP}</span>
        </div>
        {error && <div className="sub bad">★ {error}</div>}
      </div>
      <div className="acts">
        <button
          type="button"
          className={`joinbtn ${mine ? 'yes' : ''}`}
          aria-pressed={mine}
          disabled={!mine && full}
          onClick={() => (mine ? onLeave(night.id) : onJoin(night.id))}
        >
          {mine ? 'I CAN' : full ? 'FULL' : 'CAN YOU?'}
        </button>
        {canBook && (
          <button type="button" className="calbtn" disabled={busy} onClick={handleBook}>
            {booking?.status === 'failed' ? 'TRY AGAIN' : 'BOOK NOW'}
          </button>
        )}
      </div>
    </div>
  )
}

function VoteCard({ vote, justPlanned, bookings, players, me, onDeleteNight, ...actions }) {
  const card = useRef(null)
  const [first] = vote.nights

  useEffect(() => {
    if (justPlanned) card.current?.scrollIntoView({ block: 'center' })
  }, [justPlanned])

  return (
    <div className="game vote" ref={card}>
      {justPlanned && <div className="justplanned">★ ASKED — THE BOYS GOT A PUSH!</div>}
      <div className="when">
        <span className="d p2">{playerName(players, first.created_by)} WANTS TO PLAY</span>
        <span className="c p2">{vote.nights.length} {vote.nights.length === 1 ? 'TIME' : 'TIMES'}</span>
      </div>
      {vote.nights.map((night) => (
        <VoteTime
          key={night.id}
          night={night}
          booking={bookingForNight(bookings, night.id)}
          players={players}
          me={me}
          {...actions}
        />
      ))}
      <div className="note">the first time with {NIGHT_CAP} players wins and gets its court booked</div>
      {canManageNight(first, me) && (
        <div className="btnrow">
          <MoreMenu actions={[{ label: 'DELETE ALL TIMES', confirm: 'DELETE', onClick: () => onDeleteNight(first.id) }]} />
        </div>
      )}
    </div>
  )
}

// The open votes, on the matches tab. Only shows up when there are any.
export default function Votes({ votes, justPlannedId, ...shared }) {
  if (votes.length === 0) return null
  return (
    <section>
      <h2 className="p2">PICK A TIME</h2>
      {votes.map((vote) => (
        <VoteCard key={vote.id} vote={vote} justPlanned={vote.id === justPlannedId} {...shared} />
      ))}
    </section>
  )
}
