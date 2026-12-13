import { describe, expect, it } from 'vitest'
import { ATLAS_HI, labelPoint } from '../src/engine/geo'
import { countryByIso3 } from '../src/engine/countries'
import { FLAG_COAST, buildRaster, mercY } from '../src/map/raster'

const SOUTH = -58
const NORTH = 84
const shapes = ATLAS_HI.land.features.filter((f) => f.geometry && String(f.id) !== '010')
const r = buildRaster(shapes, 1024, SOUTH, NORTH)
const idOf = (iso3: string) => r.numerics.indexOf(countryByIso3(iso3)!.numeric!)
const cellAt = (lat: number, lon: number) => {
  const x = Math.floor(((lon + 180) / 360) * r.W)
  const y = Math.floor(((mercY(NORTH) - mercY(lat)) / (mercY(NORTH) - mercY(SOUTH))) * r.H)
  return r.ids[y * r.W + x]
}

describe('map raster', () => {
  it('has one map entry per country code (Australia is not just its reef)', () => {
    const codes = r.numerics.filter(Boolean)
    expect(new Set(codes).size).toBe(codes.length)
    expect(cellAt(-25, 134)).toBe(idOf('AUS')) // the outback
    expect(cellAt(-31, 146)).toBe(idOf('AUS')) // New South Wales
  })
  it('puts countries where they are', () => {
    expect(cellAt(48.86, 2.35)).toBe(idOf('FRA'))
    expect(cellAt(-15.8, -47.9)).toBe(idOf('BRA'))
    expect(cellAt(35.68, 139.7)).toBe(idOf('JPN'))
    expect(cellAt(0, -30)).toBe(0) // mid-Atlantic
  })
  it('gives every country at least one pixel, microstates included', () => {
    // Andorra, Vatican, Monaco, San Marino, Liechtenstein, Singapore, Malta, Palestine (ISO numeric).
    for (const code of ['020', '336', '492', '674', '438', '702', '470', '275']) {
      const id = r.numerics.indexOf(code)
      expect(id, code).toBeGreaterThan(0)
      expect(r.start[id + 1] - r.start[id], code).toBeGreaterThan(0)
    }
  })
  it('handles countries across the 180° line without smearing whole rows', () => {
    for (let y = 0; y < r.H; y++) {
      const row = r.ids.subarray(y * r.W, (y + 1) * r.W)
      const counts = new Map<number, number>()
      for (const id of row) if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
      for (const [, n] of counts) expect(n).toBeLessThan(r.W * 0.6)
    }
    // Russia's far east (Chukotka, past 180°E) is filled.
    expect(cellAt(66, -175)).toBe(idOf('RUS'))
  })
  it('marks coasts and measures sea distance', () => {
    const p = labelPoint(countryByIso3('ISL')!.numeric!)!
    expect(cellAt(p.lat, p.lon)).toBe(idOf('ISL'))
    const coast = r.order.subarray(r.start[idOf('ISL')], r.start[idOf('ISL') + 1]).filter((i) => r.flags[i] & FLAG_COAST)
    expect(coast.length).toBeGreaterThan(5)
    expect(r.dist[0]).toBeGreaterThan(0)
  })
})
