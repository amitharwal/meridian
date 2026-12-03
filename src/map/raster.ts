// Turns the country shapes into the pixel grid the map is drawn from. Pure (no DOM), so it
// runs in a Web Worker (raster.worker.ts) and in tests.
//
// The grid is a Mercator view of WORLD_SOUTH…WORLD_NORTH, `W` cells wide. Each cell holds the
// index of the country whose shape covers the cell's centre (exact scanline fill), plus what
// the painter needs: distance to the nearest land (sea bands), and coast/border/edge flags.
import { geoCentroid } from 'd3-geo'
import type { Feature, MultiPolygon, Polygon } from 'geojson'

export interface Raster {
  W: number
  H: number
  /** Country index per cell (0 = sea). */
  ids: Uint16Array
  /** ISO numeric code per country index (index 0 = sea, '' for shapes without a code). */
  numerics: string[]
  /** Cells to the nearest land, capped at 255 (0 on land). */
  dist: Uint8Array
  /** Per-cell FLAG_* bits. */
  flags: Uint8Array
  /** Cells of each country, grouped: country i owns order[start[i] .. start[i+1]). */
  order: Uint32Array
  start: Uint32Array
  /** Bounding box per country index: x0, y0, x1, y1 (inclusive). */
  bbox: Int32Array
}

/** Land cell next to the sea (4-neighbourhood). */
export const FLAG_COAST = 1
/** The cell east or south is another country: drawn darker, a 1-pixel border. */
export const FLAG_BORDER = 2
/** Any 4-neighbour is something else (sea or another country): a highlight's outline. */
export const FLAG_EDGE = 4

export const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360))

/** Grid height for a width, from the Mercator proportions of the shown latitudes. */
export const gridHeight = (W: number, south: number, north: number) => Math.round((W * (mercY(north) - mercY(south))) / (2 * Math.PI))

type Shape = Pick<Feature<Polygon | MultiPolygon>, 'geometry' | 'id'>

export function buildRaster(features: Shape[], W: number, south: number, north: number): Raster {
  const H = gridHeight(W, south, north)
  const top = mercY(north)
  const span = top - mercY(south)
  const gx = (lon: number) => ((lon + 180) / 360) * W
  const gy = (lat: number) => ((top - mercY(lat)) / span) * H

  const ids = new Uint16Array(W * H)
  const numerics = ['']
  features.forEach((f, fi) => {
    const id = fi + 1
    numerics[id] = f.id === undefined ? '' : String(f.id)
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
    // Unwrap each ring's longitudes so rings crossing the 180° line (Russia, Fiji) stay
    // continuous; columns are wrapped back into the grid when filling.
    const rings = polys.flat().map((ring) => {
      let prev = ring[0][0]
      let shift = 0
      return ring.map(([lon, lat]) => {
        if (lon - prev > 180) shift -= 360
        else if (prev - lon > 180) shift += 360
        prev = lon
        return [gx(lon + shift), gy(lat)] as const
      })
    })
    let minY = Infinity
    let maxY = -Infinity
    for (const r of rings) for (const p of r) {
      if (p[1] < minY) minY = p[1]
      if (p[1] > maxY) maxY = p[1]
    }
    const r0 = Math.max(0, Math.ceil(minY - 0.5))
    const r1 = Math.min(H - 1, Math.floor(maxY - 0.5))
    if (r1 < r0) return
    // Even-odd scanline fill at cell centres: each edge adds its crossing to every row it spans.
    const rows: number[][] = Array.from({ length: r1 - r0 + 1 }, () => [])
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[j]
        const [x2, y2] = ring[i]
        if (y1 === y2) continue
        const ra = Math.max(r0, Math.ceil(Math.min(y1, y2) - 0.5))
        const rb = Math.min(r1, Math.ceil(Math.max(y1, y2) - 0.5) - 1)
        for (let r = ra; r <= rb; r++) rows[r - r0].push(x1 + ((r + 0.5 - y1) * (x2 - x1)) / (y2 - y1))
      }
    }
    rows.forEach((xs, k) => {
      xs.sort((a, b) => a - b)
      const row = (r0 + k) * W
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.ceil(xs[i] - 0.5)
        const b = Math.min(a + W, Math.ceil(xs[i + 1] - 0.5))
        for (let c = a; c < b; c++) ids[row + (((c % W) + W) % W)] = id
      }
    })
  })

  // Countries too small to cover any cell centre (microstates) still get one pixel.
  const n = features.length
  const count = new Uint32Array(n + 2)
  for (let i = 0; i < ids.length; i++) count[ids[i]]++
  features.forEach((f, fi) => {
    if (count[fi + 1]) return
    const [lon, lat] = geoCentroid(f as Feature)
    const c = Math.floor(gx(lon))
    const r = Math.floor(gy(lat))
    if (r >= 0 && r < H && c >= 0 && c < W) {
      count[ids[r * W + c]]--
      ids[r * W + c] = fi + 1
      count[fi + 1]++
    }
  })

  // Cells grouped by country (CSR layout) and each country's bounding box.
  const start = new Uint32Array(n + 2)
  for (let i = 1; i <= n + 1; i++) start[i] = start[i - 1] + count[i - 1]
  const fill = start.slice()
  const order = new Uint32Array(ids.length)
  const bbox = new Int32Array((n + 1) * 4).fill(-1)
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]
    order[fill[id]++] = i
    const x = i % W
    const y = (i / W) | 0
    const b = id * 4
    if (bbox[b] < 0) {
      bbox[b] = bbox[b + 2] = x
      bbox[b + 1] = bbox[b + 3] = y
    } else {
      if (x < bbox[b]) bbox[b] = x
      if (x > bbox[b + 2]) bbox[b + 2] = x
      if (y > bbox[b + 3]) bbox[b + 3] = y
    }
  }

  // Flags from the 4-neighbourhood.
  const flags = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      const id = ids[i]
      if (!id) continue
      const e = ids[y * W + ((x + 1) % W)]
      const wv = ids[y * W + ((x - 1 + W) % W)]
      const s = y < H - 1 ? ids[i + W] : id
      const nv = y > 0 ? ids[i - W] : id
      let f = 0
      if (!e || !wv || !s || !nv) f |= FLAG_COAST
      if ((e && e !== id) || (s && s !== id)) f |= FLAG_BORDER
      if (e !== id || wv !== id || s !== id || nv !== id) f |= FLAG_EDGE
      flags[i] = f
    }
  }

  // Distance to land: two-pass chamfer transform (octile), rounder than a plain BFS.
  const INF = 1e9
  const d = new Float32Array(W * H)
  for (let i = 0; i < ids.length; i++) d[i] = ids[i] ? 0 : INF
  const D2 = Math.SQRT2
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      if (!d[i]) continue
      let v = d[i]
      if (x > 0) v = Math.min(v, d[i - 1] + 1)
      if (y > 0) {
        v = Math.min(v, d[i - W] + 1)
        if (x > 0) v = Math.min(v, d[i - W - 1] + D2)
        if (x < W - 1) v = Math.min(v, d[i - W + 1] + D2)
      }
      d[i] = v
    }
  }
  for (let y = H - 1; y >= 0; y--) {
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x
      if (!d[i]) continue
      let v = d[i]
      if (x < W - 1) v = Math.min(v, d[i + 1] + 1)
      if (y < H - 1) {
        v = Math.min(v, d[i + W] + 1)
        if (x < W - 1) v = Math.min(v, d[i + W + 1] + D2)
        if (x > 0) v = Math.min(v, d[i + W - 1] + D2)
      }
      d[i] = v
    }
  }
  const dist = new Uint8Array(W * H)
  for (let i = 0; i < d.length; i++) dist[i] = Math.min(255, Math.round(d[i]))

  return { W, H, ids, numerics, dist, flags, order, start, bbox }
}
