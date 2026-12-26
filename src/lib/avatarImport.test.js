import { describe, expect, it } from 'vitest'
import { parseAvatarText, pixelsToAvatar } from './avatarImport.js'
import { CELL_COUNT, GRID_W, PALETTE, hexToCode, codeToHex, isValidAvatar } from './pixels.js'

const avatarHexAt = (avatar, x, y) => codeToHex(avatar[y * GRID_W + x])

const red = hexToCode('#ff4d4d')
const blue = hexToCode('#2d5bff')

describe('parseAvatarText', () => {
  const code = red.repeat(CELL_COUNT / 2) + '.'.repeat(CELL_COUNT / 2)

  it('accepts a 256-char avatar code', () => {
    expect(parseAvatarText(code)).toBe(code)
  })

  it('accepts the copied 16-lines-of-16 layout and stray spaces', () => {
    const lines = code.match(/.{16}/g).join('\n')
    expect(parseAvatarText(`  ${lines}\n`)).toBe(code)
    expect(parseAvatarText(code.match(/.{4}/g).join(' '))).toBe(code)
  })

  it('rejects anything else', () => {
    expect(parseAvatarText('hello')).toBeNull()
    expect(parseAvatarText(code.slice(1))).toBeNull()
    expect(parseAvatarText(`${code.slice(1)}#`)).toBeNull()
    expect(parseAvatarText(null)).toBeNull()
  })
})

// A size×size RGBA image filled by fn(x, y) → [r, g, b, a].
function image(size, fn) {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) data.set(fn(x, y), (y * size + x) * 4)
  }
  return data
}

describe('pixelsToAvatar', () => {
  it('reads a pixel-art image scaled up 10x back to the exact 16x16 art', () => {
    // Left half red, right half blue, bottom-right quarter transparent.
    const fn = (x, y) => {
      const gx = Math.floor(x / 10)
      const gy = Math.floor(y / 10)
      if (gx >= 8 && gy >= 8) return [0, 0, 0, 0]
      return gx < 8 ? [255, 77, 77, 255] : [45, 91, 255, 255]
    }
    const avatar = pixelsToAvatar(image(160, fn), 160, 160)
    expect(isValidAvatar(avatar)).toBe(true)
    expect(avatarHexAt(avatar, 0, 0)).toBe('#ff4d4d')
    expect(avatarHexAt(avatar, 15, 0)).toBe('#2d5bff')
    expect(avatarHexAt(avatar, 15, 15)).toBeNull()
    expect(avatar[0]).toBe(red)
    expect(avatar[GRID_W - 1]).toBe(blue)
  })

  it('snaps off-palette colours to the nearest palette entry', () => {
    const avatar = pixelsToAvatar(image(16, () => [250, 80, 80, 255]), 16, 16)
    expect(new Set(avatar)).toEqual(new Set([red]))
  })

  it('ignores thin gridlines between cells', () => {
    // 20px cells of red with a 1px black line on every cell edge.
    const fn = (x, y) => (x % 20 === 0 || y % 20 === 0 ? [0, 0, 0, 255] : [255, 77, 77, 255])
    const avatar = pixelsToAvatar(image(320, fn), 320, 320)
    expect(new Set(avatar)).toEqual(new Set([red]))
  })

  it('crops a non-square image to its centre square', () => {
    // 48 wide × 16 tall: blue bands left and right, red square in the middle.
    const w = 48
    const h = 16
    const data = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) data.set(x >= 16 && x < 32 ? [255, 77, 77, 255] : [45, 91, 255, 255], (y * w + x) * 4)
    }
    expect(new Set(pixelsToAvatar(data, w, h))).toEqual(new Set([red]))
  })

  it('only ever produces palette colours', () => {
    const avatar = pixelsToAvatar(image(64, (x, y) => [x * 4, y * 4, 128, 255]), 64, 64)
    for (const c of avatar) expect(PALETTE).toContain(avatarHexAt(c.repeat(CELL_COUNT), 0, 0))
  })
})
