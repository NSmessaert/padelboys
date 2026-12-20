import { useEffect, useRef, useState } from 'react'
import Avatar from './Avatar.jsx'
import { SPECIES, avatarFromSpecies } from '../lib/avatars.js'
import {
  GRID_H,
  GRID_W,
  PALETTE,
  PALETTE_GROUPS,
  TRANSPARENT,
  decodeCells,
  encodeCells,
  hexToCode,
  isValidAvatar,
} from '../lib/pixels.js'
import { SAVED_AVATAR_LIMIT, deleteSavedAvatar, listSavedAvatars, saveAvatar } from '../lib/savedAvatars.js'
import { copyAvatarToClipboard, parseAvatarText, readAvatarFromClipboard, readAvatarFromPasteEvent } from '../lib/avatarImport.js'

const IMPORT_ERRORS = {
  text: "THAT'S NOT AN AVATAR CODE OR IMAGE",
  image: "COULD NOT READ THAT IMAGE",
  empty: 'CLIPBOARD IS EMPTY',
  denied: 'NO CLIPBOARD ACCESS — PASTE IN THE BOX BELOW',
  unsupported: 'NO CLIPBOARD ACCESS — PASTE IN THE BOX BELOW',
}

const SAVE_DEBOUNCE_MS = 600

export default function AvatarEditor({ me, onAvatarChange }) {
  const [cells, setCells] = useState(() => startingCells(me))
  const [colour, setColour] = useState(PALETTE[0])
  const [erasing, setErasing] = useState(false)
  const [note, setNote] = useState('')
  const painting = useRef(false)
  const saveTimer = useRef(null)
  // The drawing waiting for its debounced save, so closing the editor mid-wait
  // still saves the last strokes.
  const pendingSave = useRef(null)
  const onAvatarChangeRef = useRef(onAvatarChange)
  onAvatarChangeRef.current = onAvatarChange
  // Mirrors `cells` so a fast drag painting several cells in one frame always
  // reads the latest grid instead of the value captured at render.
  const cellsRef = useRef(cells)

  // Reset when switching player; don't clobber the local grid on every render.
  useEffect(() => {
    const next = startingCells(me)
    cellsRef.current = next
    setCells(next)
    setNote('')
    clearTimeout(saveTimer.current)
    pendingSave.current = null
  }, [me?.id])

  useEffect(
    () => () => {
      clearTimeout(saveTimer.current)
      if (pendingSave.current) onAvatarChangeRef.current(pendingSave.current)
    },
    [],
  )

  // The player's private list of saved avatars.
  const [saved, setSaved] = useState([])
  const [savedNote, setSavedNote] = useState('')
  const [savingToList, setSavingToList] = useState(false)

  useEffect(() => {
    if (!me?.id) return undefined
    let cancelled = false
    setSaved([])
    listSavedAvatars(me.id).then((rows) => {
      if (cancelled) return
      if (rows) setSaved(rows)
      else setSavedNote('COULD NOT LOAD YOUR AVATARS')
    })
    return () => {
      cancelled = true
    }
  }, [me?.id])

  async function handleSaveToList() {
    setSavingToList(true)
    setSavedNote('')
    const result = await saveAvatar(me.id, encodeCells(cellsRef.current))
    setSavingToList(false)
    if (result === 'duplicate') setSavedNote('ALREADY SAVED')
    else if (result === 'full') setSavedNote(`LIST FULL — DELETE ONE FIRST (MAX ${SAVED_AVATAR_LIMIT})`)
    else if (!result) setSavedNote('COULD NOT SAVE — TRY AGAIN')
    else {
      setSaved((prev) => [result, ...prev])
      setSavedNote('★ ADDED TO MY AVATARS')
    }
  }

  // Clipboard: copy the current drawing as a code, or import a code or image.
  const [clipNote, setClipNote] = useState('')
  const [showPasteBox, setShowPasteBox] = useState(false)

  function applyImport(result) {
    if (result.avatar) {
      commit(decodeCells(result.avatar))
      setShowPasteBox(false)
      setClipNote('★ IMPORTED — + SAVE THIS ONE TO KEEP IT')
      return
    }
    setClipNote(IMPORT_ERRORS[result.error] ?? IMPORT_ERRORS.text)
    if (result.error === 'denied' || result.error === 'unsupported') setShowPasteBox(true)
  }

  async function handleImport() {
    setClipNote('')
    applyImport(await readAvatarFromClipboard())
  }

  async function handlePaste(e) {
    e.preventDefault()
    applyImport(await readAvatarFromPasteEvent(e))
  }

  async function handleCopy() {
    const ok = await copyAvatarToClipboard(encodeCells(cellsRef.current))
    setClipNote(ok ? '★ CODE COPIED — PASTE IT ANYWHERE' : 'COULD NOT COPY')
  }

  async function handleDeleteSaved(id) {
    const before = saved
    setSaved((prev) => prev.filter((s) => s.id !== id))
    if (!(await deleteSavedAvatar(id))) {
      setSaved(before)
      setSavedNote('COULD NOT DELETE — TRY AGAIN')
    }
  }

  function commit(next) {
    cellsRef.current = next
    setCells(next)
    setNote('')
    clearTimeout(saveTimer.current)
    pendingSave.current = encodeCells(next)
    saveTimer.current = setTimeout(() => {
      pendingSave.current = null
      onAvatarChange(encodeCells(next)).then((ok) => setNote(ok ? '★ SAVED' : '★ COULD NOT SAVE'))
    }, SAVE_DEBOUNCE_MS)
  }

  function paint(x, y) {
    const value = erasing ? null : colour
    const prev = cellsRef.current
    if (prev[y][x] === value) return
    const next = prev.map((row) => row.slice())
    next[y][x] = value
    commit(next)
  }

  function handleDown(x, y, e) {
    e.preventDefault()
    painting.current = true
    paint(x, y)
  }

  // Touch never fires enter/over on the cells you drag across, so resolve the
  // cell under the finger from the grid geometry instead.
  function handleMove(e) {
    if (!painting.current) return
    const touch = e.touches?.[0]
    const point = touch ?? e
    const el = e.currentTarget.getBoundingClientRect()
    const x = Math.floor(((point.clientX - el.left) / el.width) * GRID_W)
    const y = Math.floor(((point.clientY - el.top) / el.height) * GRID_H)
    if (x >= 0 && x < GRID_W && y >= 0 && y < GRID_H) paint(x, y)
  }

  useEffect(() => {
    const stop = () => { painting.current = false }
    window.addEventListener('pointerup', stop)
    window.addEventListener('touchend', stop)
    return () => {
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('touchend', stop)
    }
  }, [])

  const current = encodeCells(cells)
  const preview = { ...me, avatar: current }
  const currentIsSaved = saved.some((s) => s.avatar === current)
  const blank = current === TRANSPARENT.repeat(GRID_W * GRID_H)

  return (
    <div className="ped">
      <div className="pedtop">
        <Avatar player={preview} className="lg" />
        <div className="pedmeta">
          <div className="note">{note}</div>
          <button className="pedclear" onClick={() => commit(decodeCells(TRANSPARENT.repeat(GRID_W * GRID_H)))}>
            CLEAR
          </button>
          <div className="pedclip">
            <button type="button" className="pedclear" onClick={handleImport}>
              ⇩ PASTE
            </button>
            <button type="button" className="pedclear" onClick={handleCopy}>
              ⧉ COPY
            </button>
          </div>
        </div>
      </div>
      {clipNote && <div className="note">{clipNote}</div>}
      {showPasteBox && (
        <textarea
          className="pxinput pedpaste"
          rows={2}
          placeholder="LONG-PRESS HERE → PASTE (AVATAR CODE OR IMAGE)"
          onPaste={handlePaste}
          onChange={(e) => {
            // Some keyboards insert text without a paste event.
            if (e.target.value.replace(/\s+/g, '').length >= GRID_W * GRID_H) applyImport(parseFromField(e.target.value))
          }}
        />
      )}

      <div
        className="pgrid"
        onPointerMove={handleMove}
        onTouchMove={handleMove}
      >
        {cells.map((row, y) =>
          row.map((hex, x) => (
            <button
              key={`${x}-${y}`}
              className={hex ? 'pc' : 'pc empty'}
              style={hex ? { background: hex } : undefined}
              onPointerDown={(e) => handleDown(x, y, e)}
              aria-label={`cell ${x},${y}`}
            />
          )),
        )}
      </div>

      <div className="hint" style={{ marginTop: 14 }}>COLOUR:</div>
      <div className="pedpal">
        <button
          className={erasing ? 'pw er on' : 'pw er'}
          onClick={() => setErasing(true)}
          aria-label="Eraser"
        >✕</button>
        {PALETTE_GROUPS.map((g) => (
          <span key={g.label} className="pwgroup">
            {PALETTE.slice(g.from, g.to + 1).map((c) => (
              <button
                key={c}
                className={!erasing && c === colour ? 'pw on' : 'pw'}
                style={{ background: c }}
                aria-label={c}
                onClick={() => { setColour(c); setErasing(false) }}
              />
            ))}
          </span>
        ))}
      </div>

      <div className="hint" style={{ marginTop: 14 }}>MY AVATARS:</div>
      <button
        type="button"
        className="pedclear"
        onClick={handleSaveToList}
        disabled={savingToList || currentIsSaved || blank || saved.length >= SAVED_AVATAR_LIMIT}
      >
        {currentIsSaved ? '✓ SAVED' : '+ SAVE THIS ONE'}
      </button>
      {savedNote && <div className="note">{savedNote}</div>}
      {saved.length === 0 ? (
        <div className="note">nothing saved yet — only you can see this list</div>
      ) : (
        <div className="pedsaved">
          {saved.map((s) => (
            <div key={s.id} className={`savedav ${s.avatar === current ? 'on' : ''}`}>
              <button type="button" className="use" onClick={() => commit(decodeCells(s.avatar))} aria-label="Use this avatar">
                <Avatar player={{ ...me, avatar: s.avatar }} className="sm" />
              </button>
              <button type="button" className="del" onClick={() => handleDeleteSaved(s.id)} aria-label="Delete this saved avatar">
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="hint" style={{ marginTop: 14 }}>START FROM:</div>
      <div className="pedpresets">
        {SPECIES.map((s) => (
          <button key={s.key} onClick={() => commit(decodeCells(avatarFromSpecies(s.key, me)))}>
            <Avatar player={{ ...me, avatar: avatarFromSpecies(s.key, me) }} className="sm" />
            <div className="nm p2">{s.label}</div>
          </button>
        ))}
      </div>
    </div>
  )
}

function startingCells(me) {
  if (!me) return decodeCells(TRANSPARENT.repeat(GRID_W * GRID_H))
  if (isValidAvatar(me.avatar)) return decodeCells(me.avatar)
  return decodeCells(avatarFromSpecies(me.species, me))
}

function parseFromField(text) {
  const avatar = parseAvatarText(text)
  return avatar ? { avatar } : { error: 'text' }
}
