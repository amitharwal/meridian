// How the land is coloured: each country is tinted by its real forest cover
// (World Bank), so rainforests read deep green, deserts sandy and ice caps white.
// Shared by the SVG map and its canvas stand-in so both look identical.
import { COUNTRIES, FOREST_BY_NUMERIC } from '../engine/countries'
import type { CountryShape } from '../engine/geo'

/** `unexplored` is the parchment colour of countries the player hasn't discovered yet. */
export type LandTone = 'unexplored' | 'ice' | 'forest5' | 'forest4' | 'forest3' | 'forest2' | 'dry'
export const LAND_TONES: LandTone[] = ['unexplored', 'ice', 'forest5', 'forest4', 'forest3', 'forest2', 'dry']

/** Fallback colours (the CSS custom properties --land-<tone> override them in the SVG). */
export const LAND_COLORS: Record<LandTone, string> = {
  unexplored: '#22344a',
  ice: '#cfe3ea',
  forest5: '#2f8156',
  forest4: '#4c9c63',
  forest3: '#7cb46c',
  forest2: '#b0b467',
  dry: '#d0a95a',
}

/** Antarctica, Greenland, French Southern Lands, South Georgia. */
const ICE = new Set(['010', '304', '260', '239'])
/** Only the game's countries (UN members + Palestine) can be discovered; other territories (Greenland, Western Sahara…) always show natural colours. */
const COLLECTIBLE = new Set(COUNTRIES.flatMap((c) => (c.numeric ? [c.numeric] : [])))

export function toneOf(f: CountryShape): LandTone {
  const id = String(f.id)
  if (ICE.has(id)) return 'ice'
  const forest = FOREST_BY_NUMERIC.get(id)
  if (forest === undefined) return 'forest3'
  if (forest >= 55) return 'forest5'
  if (forest >= 30) return 'forest4'
  if (forest >= 12) return 'forest3'
  if (forest >= 4) return 'forest2'
  return 'dry'
}

/**
 * Countries grouped by tone, so the map draws a handful of paths instead of hundreds.
 * With `discovered`, everything else is drawn as unexplored parchment.
 */
export function groupByTone(features: CountryShape[], discovered?: ReadonlySet<string>): Record<LandTone, CountryShape[]> {
  const groups = Object.fromEntries(LAND_TONES.map((t) => [t, [] as CountryShape[]])) as Record<LandTone, CountryShape[]>
  for (const f of features) {
    const id = String(f.id)
    const known = !discovered || !COLLECTIBLE.has(id) || discovered.has(id)
    groups[known ? toneOf(f) : 'unexplored'].push(f)
  }
  return groups
}
