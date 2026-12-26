import { describe, expect, it } from 'vitest'
import { ACCENT_PALETTE, PRESET_ROWS, SPECIES, speciesArt } from './avatars.js'

describe('speciesArt', () => {
  it('draws the human species from the player\'s own hair/skin', () => {
    const player = { hair: '#3a2a1d', skin: '#e0a878' }
    const fills = new Set(speciesArt('human', player).map((r) => r.fill))
    expect(fills.has('#3a2a1d')).toBe(true)
    expect(fills.has('#e0a878')).toBe(true)
  })

  it('draws every species within the 16x16 grid, rows exactly 16 wide', () => {
    for (const rows of Object.values(PRESET_ROWS)) {
      rows.forEach((row) => expect(row).toHaveLength(16))
      expect(rows.length).toBeLessThanOrEqual(13)
    }
    for (const s of SPECIES) {
      for (const r of speciesArt(s.key, { hair: '#3a2a1d', skin: '#e0a878' })) {
        expect(r.x + r.w, s.key).toBeLessThanOrEqual(16)
        expect(r.y + r.h, s.key).toBeLessThanOrEqual(16)
      }
    }
  })

  it('draws non-human species from fixed art, ignoring the player\'s hair/skin', () => {
    const player = { hair: '#3a2a1d', skin: '#e0a878' }
    const rects = speciesArt('bear', player)
    expect(rects.some((r) => r.fill === player.hair)).toBe(false)
    expect(rects.some((r) => r.fill === player.skin)).toBe(false)
    expect(rects.length).toBeGreaterThan(0)
  })

  it('produces distinct art for every species', () => {
    const player = { hair: '#000', skin: '#fff' }
    const all = SPECIES.map((s) => JSON.stringify(speciesArt(s.key, player)))
    expect(new Set(all).size).toBe(SPECIES.length)
  })

  it('dresses every species in the player\'s accent colour', () => {
    for (const s of SPECIES) {
      const fills = speciesArt(s.key, { hair: '#3a2a1d', skin: '#e0a878', accent: '#8a5ad8' }).map((r) => r.fill)
      expect(fills, s.key).toContain('#8a5ad8')
    }
  })
})
