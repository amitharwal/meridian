#!/usr/bin/env node
// Builds public/map/relief.png — mountain shading for the world map.
//
//   Source: Natural Earth 1:50m Shaded Relief (SR_50M, public domain)
//           https://www.naturalearthdata.com/downloads/50m-raster-data/50m-shaded-relief/
//   Download once (11 MB) and unzip into .cache/naturalearth/SR_50M/ (git-ignored):
//     curl -L -o .cache/naturalearth/SR_50M.zip https://naturalearth.s3.amazonaws.com/50m_raster/SR_50M.zip
//     unzip .cache/naturalearth/SR_50M.zip -d .cache/naturalearth/SR_50M
//   Run: npm run relief
//
// The equirectangular source is reprojected into the game's Mercator projection,
// covering exactly the map's view (WORLD_SOUTH…WORLD_NORTH in src/map/WorldMap.ts —
// keep the two in sync), so the map can stretch it over the land with no runtime
// reprojection. Flat ground is white and shadows
// are grey, so the map multiplies it over the land colours.
import { geoMercator, geoPath } from 'd3-geo'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fromArrayBuffer } from 'geotiff'
import { PNG } from 'pngjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(ROOT, '.cache/naturalearth/SR_50M/SR_50M.tif')
const OUT = join(ROOT, 'public/map/relief.png')
/** Wide enough to stay crisp at moderate zoom; the map fades relief out when zoomed in further. */
const OUT_WIDTH = 3200
/** Darkest a shadow can get (0–1). */
const STRENGTH = 0.7
/** Contrast: shade values are scaled by GAIN after a power curve of CURVE (< 1 lifts faint relief). */
const GAIN = 2.2
const CURVE = 0.8

const buf = readFileSync(SRC)
const tiff = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
const image = await tiff.getImage()
const [band] = await image.readRasters({ samples: [0] })
const sw = image.getWidth()
const sh = image.getHeight()
console.log(`Source ${sw}×${sh}`)

// Flat terrain is the most common shade; normalise so it becomes white.
const hist = new Uint32Array(256)
for (let i = 0; i < band.length; i++) hist[band[i]]++
const flat = hist.indexOf(Math.max(...hist))
console.log(`Flat level ${flat}`)

const WORLD_SOUTH = -58
const WORLD_NORTH = 84
const box = { type: 'MultiPoint', coordinates: [[-180, WORLD_SOUTH], [180, WORLD_NORTH]] }
const proj = geoMercator().fitWidth(OUT_WIDTH, box)
const [[x0, y0], [x1, y1]] = geoPath(proj).bounds(box)
const W = Math.round(x1 - x0)
const H = Math.round(y1 - y0)

const sample = (lon, lat) => {
  const fx = ((lon + 180) / 360) * (sw - 1)
  const fy = ((90 - lat) / 180) * (sh - 1)
  const ix = Math.floor(fx)
  const iy = Math.floor(fy)
  const tx = fx - ix
  const ty = fy - iy
  const at = (x, y) => band[Math.min(sh - 1, y) * sw + Math.min(sw - 1, x)]
  return (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty
}

const png = new PNG({ width: W, height: H, colorType: 0, inputColorType: 0, bitDepth: 8 })
png.data = Buffer.alloc(W * H, 255)
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const px = x + x0 + 0.5
    const py = y + y0 + 0.5
    const ll = proj.invert([px, py])
    if (!ll || !Number.isFinite(ll[0])) continue
    // 0 = flat or sunlit, 1 = deepest shadow; a power curve deepens mid-tones so ranges read clearly.
    const shade = Math.max(0, 1 - sample(ll[0], ll[1]) / flat) ** CURVE
    png.data[y * W + x] = Math.round(255 * (1 - Math.min(1, shade * GAIN) * STRENGTH))
  }
}

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, PNG.sync.write(png, { colorType: 0, inputColorType: 0 }))
console.log(`Wrote ${W}×${H} → ${OUT} (${(readFileSync(OUT).length / 1e6).toFixed(2)} MB)`)
