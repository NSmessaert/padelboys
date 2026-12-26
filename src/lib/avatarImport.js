import { CELL_COUNT, GRID_H, GRID_W, TRANSPARENT, isValidAvatar, nearestCode } from './pixels.js'

// Importing avatars from the clipboard, as either:
//   * an avatar code: the 256-char string the COPY button puts there (rows may
//     be split over lines or spaced out — whitespace is ignored), or
//   * an image: cropped to its centre square, cut into a 16x16 grid, and each
//     cell coloured with the palette colour most of its pixels are closest to.

export function parseAvatarText(text) {
  if (typeof text !== 'string') return null
  const compact = text.replace(/\s+/g, '')
  return isValidAvatar(compact) ? compact : null
}

// How many sample points per cell side. Enough to see past anti-aliasing and
// gridlines at cell edges without sampling every pixel of a big screenshot.
const SAMPLES = 5
const OPAQUE = 128

// rgba: a flat RGBA byte array (canvas ImageData.data) of a width×height image.
export function pixelsToAvatar(rgba, width, height) {
  const side = Math.min(width, height)
  if (side < 1) return null
  const left = Math.floor((width - side) / 2)
  const top = Math.floor((height - side) / 2)
  const cell = side / GRID_W

  let out = ''
  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const votes = new Map()
      let transparent = 0
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          // Sample the middle of the cell more than its edges.
          const px = Math.min(width - 1, Math.floor(left + (gx + (sx + 0.5) / SAMPLES) * cell))
          const py = Math.min(height - 1, Math.floor(top + (gy + (sy + 0.5) / SAMPLES) * cell))
          const i = (py * width + px) * 4
          if (rgba[i + 3] < OPAQUE) {
            transparent++
            continue
          }
          const code = nearestCode(toHex(rgba[i], rgba[i + 1], rgba[i + 2]))
          votes.set(code, (votes.get(code) ?? 0) + 1)
        }
      }
      let best = TRANSPARENT
      let bestCount = transparent
      for (const [code, count] of votes) {
        if (count > bestCount) {
          best = code
          bestCount = count
        }
      }
      out += best
    }
  }
  return out.length === CELL_COUNT ? out : null
}

function toHex(r, g, b) {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

// Browser side: turns a pasted image Blob into an avatar string.
export async function imageBlobToAvatar(blob) {
  const bitmap = await createImageBitmap(blob)
  // Cap the working size: a 16x16 result never needs a 4K screenshot.
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  return pixelsToAvatar(ctx.getImageData(0, 0, width, height).data, width, height)
}

// Reads whatever the clipboard holds via the async Clipboard API. Returns
// { avatar } on success, { error } with a reason otherwise. Must run inside a
// tap (iOS shows its own "Paste" confirmation).
export async function readAvatarFromClipboard() {
  if (!navigator.clipboard) return { error: 'unsupported' }
  try {
    if (navigator.clipboard.read) {
      const items = await navigator.clipboard.read()
      for (const item of items) {
        const imageType = item.types.find((t) => t.startsWith('image/'))
        if (imageType) {
          const avatar = await imageBlobToAvatar(await item.getType(imageType))
          return avatar ? { avatar } : { error: 'image' }
        }
        if (item.types.includes('text/plain')) {
          const text = await (await item.getType('text/plain')).text()
          return avatarFromText(text)
        }
      }
      return { error: 'empty' }
    }
    return avatarFromText(await navigator.clipboard.readText())
  } catch (err) {
    console.warn('clipboard read failed', err)
    return { error: 'denied' }
  }
}

// Same, for a paste event (the fallback field where clipboard access is off).
export async function readAvatarFromPasteEvent(event) {
  const data = event.clipboardData
  if (!data) return { error: 'empty' }
  const file = [...data.files].find((f) => f.type.startsWith('image/'))
  if (file) {
    const avatar = await imageBlobToAvatar(file)
    return avatar ? { avatar } : { error: 'image' }
  }
  return avatarFromText(data.getData('text/plain'))
}

export function avatarFromText(text) {
  const avatar = parseAvatarText(text)
  return avatar ? { avatar } : { error: text?.trim() ? 'text' : 'empty' }
}

export async function copyAvatarToClipboard(avatar) {
  // 16 lines of 16 so it's readable when pasted into a chat.
  const rows = avatar.match(new RegExp(`.{${GRID_W}}`, 'g')).join('\n')
  try {
    await navigator.clipboard.writeText(rows)
    return true
  } catch (err) {
    console.warn('clipboard write failed', err)
    return false
  }
}
