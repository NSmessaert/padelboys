import { artFromRows, cellsToRects, decodeCells } from './pixels.js'

export const ACCENT_PALETTE = [
  '#ffb03a', '#ff4d8d', '#7fd4e8', '#0f7f74',
  '#b18ad1', '#ffe9cf', '#ffd23a', '#8a5ad8',
]

export const SPECIES = [
  { key: 'human', label: 'Human' },
  { key: 'bear', label: 'Bear' },
  { key: 'penguin', label: 'Penguin' },
  { key: 'bird', label: 'Bird' },
  { key: 'panda', label: 'Panda' },
  { key: 'wolf', label: 'Wolf' },
]

const DARK = '#140a20'
const WHITE = '#ffffff'

// Shoulders across the bottom three rows, in the player's own accent colour.
const SHOULDERS = ['...AAAAAAAAAA...', '.AAAAAAAAAAAAAA.', 'AAAAAAAAAAAAAAAA']

// The premade characters on the 16x16 avatar grid. Each row is one line of
// pixels; the key under each drawing maps its letters to palette colours, '.'
// is transparent. A is the player's accent (added in avatarFromSpecies).
const FIXED_ART = {
  bear: {
    rows: [
      '.BBB........BBB.',
      'BBMBBFFFFFFBBMBB',
      'BBBFFFFFFFFFFBBB',
      '.FFFFFFFFFFFFFF.',
      '.FFFFFFFFFFFFFF.',
      '.FFKKFFFFFFKKFF.',
      '.FFKKFFFFFFKKFF.',
      '.FFFFFMMMMFFFFF.',
      '.FFFFMMKKMMFFFF.',
      '.FFFFMMKKMMFFFF.',
      '..FFFMMMMMMFFF..',
      '...FFFFFFFFFF...',
      '.....FFFFFF.....',
    ],
    key: { B: '#5a3418', F: '#8a5a34', M: '#e0b88a', K: DARK },
  },
  penguin: {
    rows: [
      '....DDDDDDDD....',
      '..DDDDDDDDDDDD..',
      '.DDDDDDDDDDDDDD.',
      '.DDDWWWWWWWWDDD.',
      'DDDWWWWWWWWWWDDD',
      'DDWWKKWWWWKKWWDD',
      'DDWWKKWWWWKKWWDD',
      'DDWWWWWOOWWWWWDD',
      'DDWWWWOOOOWWWWDD',
      'DDWWWWWWWWWWWWDD',
      '.DDWWWWWWWWWWDD.',
      '..DDWWWWWWWWDD..',
      '....DDDDDDDD....',
    ],
    key: { D: '#181818', W: '#f4f4f4', O: '#ff8a2a', K: DARK },
  },
  bird: {
    rows: [
      '......BB........',
      '.....BBB........',
      '....LLLLLL......',
      '...LLLLLLLLL....',
      '..LLLLLLLLLLL...',
      '..LLLWKLLLLLLL..',
      '.LLLLWKLLLLLLL..',
      '.LLLLLLLLLLLOOO.',
      '.LLLLLLLLLLOOOOO',
      '.LLLLLLLLLLLOOO.',
      '.BLLLLLLLLLLLL..',
      '..BLLLLLLLLLLB..',
      '...BBBBBBBBBB...',
    ],
    key: { L: '#7fd4e8', B: '#4fb8d8', O: '#ff8a2a', W: WHITE, K: DARK },
  },
  panda: {
    rows: [
      '.DDD........DDD.',
      'DDDDD......DDDDD',
      'DDDWWWWWWWWWWDDD',
      '.WWWWWWWWWWWWWW.',
      '.WWWWWWWWWWWWWW.',
      '.WWDDDWWWWDDDWW.',
      '.WDDEDDWWDDEDDW.',
      '.WDDDDWWWWDDDDW.',
      '.WWDDWWWWWWDDWW.',
      '.WWWWWWDDWWWWWW.',
      '..WWWWDDDDWWWW..',
      '...WWWWWWWWWW...',
      '.....WWWWWW.....',
    ],
    key: { D: '#181818', W: '#f4f4f4', E: WHITE },
  },
  wolf: {
    rows: [
      '.G............G.',
      '.GG..........GG.',
      '.GPG........GPG.',
      '.GPPGGGGGGGGPPG.',
      '.GPPPPPPPPPPPPG.',
      '.PPPPPPPPPPPPPP.',
      '.PQYKQQQQQQYKQP.',
      '.QQQQQQQQQQQQQQ.',
      '.QQQQQMMMMQQQQQ.',
      '..QQQMMKKMMQQQ..',
      '..QQQMMMMMMQQQ..',
      '...QQMMMMMMQQ...',
      '.....QMMMMQ.....',
    ],
    key: { G: '#4a5568', P: '#6b7a90', Q: '#8d9cb0', M: '#e6ecf5', Y: '#ffd23a', K: DARK },
  },
}

// Humans take the player's own hair and skin colours.
const HUMAN_ROWS = [
  '....HHHHHHHH....',
  '..HHHHHHHHHHHH..',
  '.HHHHHHHHHHHHHH.',
  '.HHHHHHHHHHHHHH.',
  '.HHSSSSSSSSSSHH.',
  '.HSSSSSSSSSSSSH.',
  '.HSSWKSSSSWKSSH.',
  '.SSSWKSSSSWKSSS.',
  '.SSSSSSSSSSSSSS.',
  '..SSSSSSSSSSSS..',
  '..SSSSMMMMSSSS..',
  '...SSSSSSSSSS...',
  '.....SSSSSS.....',
]

export const PRESET_ROWS = { ...Object.fromEntries(Object.entries(FIXED_ART).map(([k, v]) => [k, v.rows])), human: HUMAN_ROWS }

// A premade character as an avatar string, also used as a starting point in
// the editor.
export function avatarFromSpecies(species, player) {
  const shirt = { A: player?.accent ?? ACCENT_PALETTE[0] }
  if (species === 'human' || !FIXED_ART[species]) {
    return artFromRows([...HUMAN_ROWS, ...SHOULDERS], {
      H: player?.hair ?? '#3a2a1d',
      S: player?.skin ?? '#e0a878',
      M: '#a05a3c',
      W: WHITE,
      K: DARK,
      ...shirt,
    })
  }
  const { rows, key } = FIXED_ART[species]
  return artFromRows([...rows, ...SHOULDERS], { ...key, ...shirt })
}

export function speciesArt(species, player) {
  return cellsToRects(decodeCells(avatarFromSpecies(species, player)))
}
