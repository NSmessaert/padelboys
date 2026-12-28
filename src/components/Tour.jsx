import { useRef, useState } from 'react'
import { PushSwitch } from './Notifications.jsx'
import { AddTimeButton, PickedTimes } from './PlanGame.jsx'
import PlayerChip from './PlayerChip.jsx'
import { TimeButton } from './PlannedGame.jsx'
import { PairButton, ScorePad } from './SetEntry.jsx'
import SlotPicker, { pickedSlot } from './SlotPicker.jsx'
import { FULL_SET_SCORES } from '../lib/scores.js'
import { dayCells } from '../lib/booking.js'
import { formatNightWhen } from '../lib/nights.js'
import { MAX_VOTE_TIMES } from '../lib/votes.js'
import { addMinutes, dateKey, formatDay, formatWeeksAway, startOfWeek, timeKey } from '../lib/dates.js'

// Made-up players and games: the slides show the app's own buttons and cards,
// so they keep looking like the real thing.
const PLAYERS = [
  { id: 'demo-1', name: 'YOU', species: 'panda' },
  { id: 'demo-2', name: 'ANN', species: 'bear' },
  { id: 'demo-3', name: 'BOB', species: 'penguin' },
  { id: 'demo-4', name: 'CAS', species: 'wolf' },
]

function nextWeek(weekday, hour) {
  const d = startOfWeek(new Date())
  d.setDate(d.getDate() + 7 + weekday)
  d.setHours(hour, 0, 0, 0)
  return d
}

function demoTime(startsAt, playerCount, mine) {
  const ids = PLAYERS.slice(mine ? 0 : 1).slice(0, playerCount).map((p) => p.id)
  return {
    night: { id: `demo-${+startsAt}`, starts_at: startsAt, ends_at: addMinutes(startsAt, 120), playerIds: new Set(ids) },
    taken: false,
    live: false,
  }
}

const nothing = () => {}

// The start on the strip in the slide about proposing, as a half-hour cell.
const PICKED_CELL = 4

function JoinPicture() {
  const times = [demoTime(nextWeek(1, 18), 3, true), demoTime(nextWeek(3, 20), 1, false)]
  return (
    <div className="game planned">
      <div className="when">
        <span className="d p2">ANN WANTS TO PLAY</span>
        <span className="weeks p2">{formatWeeksAway(times.map((t) => t.night.starts_at))}</span>
      </div>
      {times.map((t) => (
        <div className="dayrow" key={t.night.id}>
          <span className="p2">{formatDay(t.night.starts_at).replace(' ', '\n')}</span>
          <div className="times"><TimeButton time={t} me={PLAYERS[0]} onJoin={nothing} onLeave={nothing} /></div>
        </div>
      ))}
    </div>
  )
}

function BookedPicture() {
  return (
    <div className="game booked">
      <div className="when">
        <span className="d p2">{formatDay(nextWeek(1, 18))} · 18:00</span>
        <span className="courtb p2">COURT 2</span>
      </div>
      <div className="avs">
        {PLAYERS.map((p) => <PlayerChip key={p.id} player={p} />)}
        <span className="c p2 count">4/4</span>
      </div>
    </div>
  )
}

// One time added, a second one picked on the strip.
function PlanPicture() {
  const day = nextWeek(1, 0)
  const cells = dayCells(day)
  const courts = cells.map((_, i) => (i < 2 ? [] : i < 4 ? [2] : [1, 2]))
  const picked = pickedSlot(day, PICKED_CELL, 120)
  const added = nextWeek(0, 18)
  const availability = { days: [{ date: dateKey(day), start: timeKey(cells[0]), courts }] }
  return (
    <div className="box">
      <div className="dayhead"><span className="p2">{formatDay(day)}</span></div>
      <SlotPicker day={day} availability={availability} startIndex={PICKED_CELL} minutes={120} onStart={nothing} onMinutes={nothing} />
      <AddTimeButton label={`+ ADD ${formatNightWhen(picked.startsAt, picked.endsAt)}`} onClick={nothing} />
      <PickedTimes times={[{ startsAt: added, endsAt: addMinutes(added, 120) }]} onRemove={nothing} />
      <button type="button" className="shuf">PLAN GAME</button>
    </div>
  )
}

function ScorePicture() {
  const [you, ann, bob, cas] = PLAYERS
  return (
    <div className="box setentry">
      <div className="vs">
        <PairButton pair={[you, ann]} on onClick={nothing} />
        <span className="p2">VS</span>
        <PairButton pair={[bob, cas]} on={false} onClick={nothing} />
      </div>
      <div className="q p2">BOB + CAS GOT</div>
      <ScorePad scores={FULL_SET_SCORES} onScore={nothing} />
    </div>
  )
}

const SLIDES = [
  { title: 'TAP WHEN YOU CAN', picture: JoinPicture, text: <>Games under <b>PROPOSED</b> need players. Tap every time that suits you.</> },
  { title: '4 PLAYERS = COURT', picture: BookedPicture, text: <>Once four people are in, the app books the court. A <b>gold card</b> means it's booked.</> },
  { title: 'PROPOSE A GAME', picture: PlanPicture, text: <>Tap <b>+</b>, pick a day and a time. Green means a court is free. Not sure when? Propose up to {MAX_VOTE_TIMES} times at once.</> },
  { title: 'AFTER THE GAME', picture: ScorePicture, text: <>Tap who won, then the score. The ranking updates when you <b>finish the night</b>.</> },
  { title: "DON'T MISS A GAME", text: <>Hear it when someone proposes a game or when there's one spot left.</> },
]

const SWIPE_PX = 50

// How the app works, in a few slides. Opens by itself once, and from the ?
// in the header.
export default function Tour({ push, onClose }) {
  const [index, setIndex] = useState(0)
  const touchX = useRef(null)
  const { title, picture: Picture, text } = SLIDES[index]
  const last = index === SLIDES.length - 1

  function go(step) {
    setIndex((i) => Math.min(SLIDES.length - 1, Math.max(0, i + step)))
  }

  function handleTouchEnd(e) {
    const moved = e.changedTouches[0].clientX - touchX.current
    if (Math.abs(moved) >= SWIPE_PX) go(moved < 0 ? 1 : -1)
  }

  return (
    <div
      className="ob on tour"
      role="dialog"
      aria-modal="true"
      aria-label="how it works"
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX }}
      onTouchEnd={handleTouchEnd}
    >
      {!last && <button type="button" className="linkbtn skip" onClick={onClose}>skip</button>}
      <div className="slide">
        <div className="obtitle p2">{title}</div>
        {Picture ? <div className="picture" inert="" aria-hidden="true"><Picture /></div> : <div className="box"><PushSwitch push={push} /></div>}
        <div className="steps">{text}</div>
      </div>
      <div className="dots" aria-label={`slide ${index + 1} of ${SLIDES.length}`}>
        {SLIDES.map((s, i) => <i key={s.title} className={i === index ? 'on' : ''} />)}
      </div>
      <div className="obrow">
        {index > 0 && <button type="button" className="shuf ghost" onClick={() => go(-1)}>BACK</button>}
        <button type="button" className="shuf" onClick={last ? onClose : () => go(1)}>{last ? "LET'S PLAY" : 'NEXT'}</button>
      </div>
    </div>
  )
}
