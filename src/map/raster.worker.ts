// Builds the map's pixel grid off the main thread (see raster.ts), so loading never stalls the page.
import type { MultiPolygon, Polygon, FeatureCollection } from 'geojson'
import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import { mergeSameId } from '../engine/shapes'
import { buildRaster } from './raster'

interface Request {
  topology: Topology<{ countries: GeometryCollection }>
  width: number
  south: number
  north: number
  hidden: string[]
}

self.onmessage = (e: MessageEvent<Request>) => {
  const { topology, width, south, north, hidden } = e.data
  const fc = feature(topology, topology.objects.countries) as FeatureCollection<Polygon | MultiPolygon>
  const shapes = mergeSameId(fc.features).filter((f) => f.geometry && !hidden.includes(String(f.id)))
  const r = buildRaster(shapes, width, south, north)
  ;(self as unknown as Worker).postMessage(r, [r.ids.buffer, r.dist.buffer, r.flags.buffer, r.order.buffer, r.start.buffer, r.bbox.buffer])
}
