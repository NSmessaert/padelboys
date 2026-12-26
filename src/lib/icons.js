import { CODE_ALPHABET, PALETTE, TRANSPARENT, hexToCode } from './pixels.js'

// The icons keep their own 10x10 grid (the size they were designed at) but use
// the avatars' encoding and palette, so they draw through avatarToRects().
export const ICON_SIZE = 10

// Logistics icons in the avatar encoding: a 10x10 grid of PALETTE codes as
// one 100-char string ('.' is transparent). Rows are joined below only to keep
// the art readable here.
//
//   6 #ffffff white  3 #8a8a8a grey  x #ffd23a yellow  u #ffb03a orange
//   X #ff4d8d pink   5 #f4f4f4 shine 4 #c8c8c8 silver
export const ICONS = {
  ball: [
    '..........',
    '..........',
    '...xxxx...',
    '..6xxxx6..',
    '..x6xx6x..',
    '..x6xx6u..',
    '..6xxxu6..',
    '...uuuu...',
    '..........',
    '..........',
  ].join(''),
  can: [
    '..........',
    '..........',
    '...4444...',
    '...5uuu...',
    '...5XXX...',
    '...5uuu...',
    '...5uuu...',
    '...3333...',
    '..........',
    '..........',
  ].join(''),
}

// The cool greys, darkest first.
export const GREYS = ['#4a5568', '#6b7a90', '#8d9cb0'].map(hexToCode)

function luminance(hex) {
  const n = Number.parseInt(hex.slice(1), 16)
  return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)
}

// The "not yet" version of an icon: same pixels, each colour swapped for a
// grey by its brightness rank within the icon, so the shading (seams, shine)
// still reads while clearly being off.
export function greyedOut(art) {
  const codes = [...new Set([...art].filter((c) => c !== TRANSPARENT))].sort(
    (a, b) => luminance(PALETTE[CODE_ALPHABET.indexOf(a)]) - luminance(PALETTE[CODE_ALPHABET.indexOf(b)]),
  )
  const greyFor = new Map(
    codes.map((c, i) => [c, codes.length === 1 ? GREYS[1] : GREYS[Math.floor((i * GREYS.length) / codes.length)]]),
  )
  return [...art].map((c) => (c === TRANSPARENT ? c : greyFor.get(c))).join('')
}
