// Shape clean-up shared by the scoring shapes (engine/geo.ts) and the map's raster worker.
// No data imports here, so the worker can use it without bundling the topology twice.
import type { Feature, MultiPolygon, Polygon } from 'geojson'

/**
 * Natural Earth gives a few countries more than one shape under the same ISO code: Australia
 * (036) also covers the Ashmore and Cartier Islands. Anything keyed by code would only see one
 * of them (the map coloured in the reef, not Australia; "Where is Australia?" was scored
 * against the reef), so shapes sharing a code are combined into one MultiPolygon, kept where
 * the first one was. Shapes without a code (Kosovo, N. Cyprus…) are left alone.
 */
export function mergeSameId<F extends Feature<Polygon | MultiPolygon>>(features: F[]): F[] {
  const first = new Map<string, number>()
  const out: F[] = []
  for (const f of features) {
    const id = f.id === undefined ? undefined : String(f.id)
    const at = id === undefined || !f.geometry ? undefined : first.get(id)
    if (at === undefined) {
      if (id !== undefined && f.geometry) first.set(id, out.length)
      out.push(f)
      continue
    }
    const polys = (g: Polygon | MultiPolygon) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
    out[at] = { ...out[at], geometry: { type: 'MultiPolygon', coordinates: [...polys(out[at].geometry), ...polys(f.geometry)] } }
  }
  return out
}
