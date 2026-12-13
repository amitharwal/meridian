// Country shapes and geographic maths, shared by the engine (scoring) and the map (drawing).
// Shapes: Natural Earth via world-atlas — 1:50m (detailed) and 1:110m (light).
import { geoArea, geoBounds, geoCentroid, geoContains } from 'd3-geo'
import type { Feature, FeatureCollection, MultiLineString, MultiPolygon, Polygon, Position } from 'geojson'
import { feature, mesh } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import worldHi from 'world-atlas/countries-50m.json'
import worldLo from 'world-atlas/countries-110m.json'
import { mergeSameId } from './shapes'
import type { LatLon } from './types'

export type CountryShape = Feature<Polygon | MultiPolygon>
type Topo = Topology<{ countries: GeometryCollection }>

const mergeShapes = (fc: FeatureCollection<Polygon | MultiPolygon>) => ({ ...fc, features: mergeSameId(fc.features) })

function load(t: Topo) {
  return {
    land: mergeShapes(feature(t, t.objects.countries) as FeatureCollection<Polygon | MultiPolygon>),
    borders: mesh(t, t.objects.countries, (a, b) => a !== b) as MultiLineString,
  }
}

export const ATLAS_HI = load(worldHi as unknown as Topo)
export const ATLAS_LO = load(worldLo as unknown as Topo)

const SHAPES = new Map(ATLAS_HI.land.features.map((f) => [String(f.id), f as CountryShape]))
/** Detailed shape for an ISO numeric code. */
export const shapeOf = (numeric: string) => SHAPES.get(numeric)

/** A country's largest landmass — so France frames Europe, not French Guiana too. */
export function mainland(f: CountryShape): CountryShape {
  if (f.geometry.type !== 'MultiPolygon') return f
  let best = f.geometry.coordinates[0]
  let bestArea = -1
  for (const coords of f.geometry.coordinates) {
    const a = geoArea({ type: 'Polygon', coordinates: coords })
    if (a > bestArea) {
      bestArea = a
      best = coords
    }
  }
  return { ...f, geometry: { type: 'Polygon', coordinates: best } }
}

/** A point to mark a country by: the centre of its largest landmass (Paris-side France, not French Guiana). */
export function labelPoint(numeric: string): LatLon | null {
  const shape = shapeOf(numeric)
  if (!shape) return null
  const [lon, lat] = geoCentroid(mainland(shape))
  return { lon, lat }
}

/** Great-circle distance in kilometres. */
export function distanceKm(a: LatLon, b: LatLon): number {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Distance from a point to a country: 0 if inside, otherwise to the nearest
 * point on its outline (closest vertex of the 1:50m shape — accurate to a few km).
 */
export function distanceToCountry(p: LatLon, numeric: string): { km: number; nearest: LatLon } {
  const shape = shapeOf(numeric)
  if (!shape) throw new Error(`No map shape for country ${numeric}`)
  if (geoContains(shape, [p.lon, p.lat])) return { km: 0, nearest: p }
  const rings: Position[][] = shape.geometry.type === 'Polygon' ? shape.geometry.coordinates : shape.geometry.coordinates.flat()
  let best = { km: Infinity, nearest: p }
  for (const ring of rings) {
    for (const [lon, lat] of ring) {
      const km = distanceKm(p, { lat, lon })
      if (km < best.km) best = { km, nearest: { lat, lon } }
    }
  }
  return best
}

// Bounding boxes for a quick reject before the exact point-in-polygon test.
const BOXES = ATLAS_HI.land.features.map((f) => ({ f: f as CountryShape, box: geoBounds(f) }))

/** ISO numeric code of the country containing a point, or null (sea). */
export function countryAt(p: LatLon): string | null {
  for (const { f, box } of BOXES) {
    const [[w, s], [e, n]] = box
    const inLon = w <= e ? p.lon >= w && p.lon <= e : p.lon >= w || p.lon <= e // boxes crossing the antimeridian
    if (!inLon || p.lat < s || p.lat > n) continue
    if (geoContains(f, [p.lon, p.lat])) return String(f.id)
  }
  return null
}
