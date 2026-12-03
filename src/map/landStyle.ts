// How the pixel map is coloured. Land is tinted by each country's real forest cover (World
// Bank), so rainforests read deep green, deserts sandy and ice caps white; undiscovered
// countries are fogged. Everything here is a plain colour: WorldMap paints it cell by cell.
import { COUNTRIES, FOREST_BY_NUMERIC } from '../engine/countries'

/** `unexplored` is the fog over countries the player hasn't discovered yet. */
export type LandTone = 'unexplored' | 'ice' | 'forest5' | 'forest4' | 'forest3' | 'forest2' | 'dry'

export const LAND_COLORS: Record<LandTone, string> = {
  unexplored: '#3a4c63',
  ice: '#cfe3ea',
  forest5: '#2f8156',
  forest4: '#4c9c63',
  forest3: '#7cb46c',
  forest2: '#b0b467',
  dry: '#d0a95a',
}

export const PIXEL = {
  /** Sea bands from the coast outward; the last is open sea. */
  sea: ['#21607e', '#1b5172', '#174565', '#123a5c', '#0e2f51'],
  /** Faint dashed lines of latitude/longitude over open sea. */
  graticule: '#15406a',
  /** Every fourth diagonal of fogged land, for a hatched look. */
  fogHatch: '#465971',
  coast: '#e8d9a8',
  /** Outline of highlighted countries. */
  outline: '#fff7df',
  highlight: { accent: '#ffd25e', a: '#ff6b8a', b: '#b49cff', trail: '#4c9c63' },
  /** Relief shading levels (multipliers), lightest first. */
  shade: [1, 0.86, 0.74, 0.62],
  /** Border pixels are this much darker. */
  border: 0.55,
} as const

/** Antarctica, Greenland, French Southern Lands, South Georgia. */
const ICE = new Set(['010', '304', '260', '239'])
/** Only the game's countries (UN members + Palestine) can be discovered; other territories (Greenland, Western Sahara…) always show natural colours. */
const COLLECTIBLE = new Set(COUNTRIES.flatMap((c) => (c.numeric ? [c.numeric] : [])))

export const isCollectible = (numeric: string) => COLLECTIBLE.has(numeric)

/** Natural colour of a map shape (ISO numeric), by forest cover. */
export function toneOf(numeric: string): LandTone {
  if (ICE.has(numeric)) return 'ice'
  const forest = FOREST_BY_NUMERIC.get(numeric)
  if (forest === undefined) return 'forest3'
  if (forest >= 55) return 'forest5'
  if (forest >= 30) return 'forest4'
  if (forest >= 12) return 'forest3'
  if (forest >= 4) return 'forest2'
  return 'dry'
}
