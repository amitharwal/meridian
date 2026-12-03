// The one world map, shared by every screen for the whole session. It is pixel art drawn
// natively on a canvas:
//
// - At load, a Web Worker turns the Natural Earth shapes into a grid of cells (raster.ts),
//   GRID_WIDTH wide, each knowing its country. The cells are painted once into an off-screen
//   image: sea bands, sand coast, relief shading, border pixels, fog of war.
// - Every frame is then ONE drawImage of that image with the current pan/zoom, nearest-
//   neighbour scaled — cheap in every browser (the old SVG map stalled Firefox for 100–200 ms).
// - Discoveries, highlights and flashes repaint only the affected country's cells.
//
// Scoring never uses the pixels: pins are exact latitude/longitude against the real shapes
// (engine/geo.ts). Overlays that move (pins, guess line, Border Run trail) live in light
// screen-space layers above the canvas.
//
// Projection: Mercator, latitudes WORLD_SOUTH…WORLD_NORTH (Antarctica left out); relief comes
// from public/map/relief.png, pre-projected to exactly this box (scripts/build-relief.mjs).
import { geoInterpolate, geoMercator, geoPath } from 'd3-geo'
import { pointer, select, type Selection } from 'd3-selection'
import 'd3-transition'
import { zoom, zoomIdentity, type D3ZoomEvent, type ZoomBehavior, type ZoomTransform } from 'd3-zoom'
import type { MultiPoint } from 'geojson'
import worldHi from 'world-atlas/countries-50m.json'
import { mainland, shapeOf } from '../engine/geo'
import type { LatLon } from '../engine/types'
import { LAND_COLORS, PIXEL, isCollectible, toneOf } from './landStyle'
import { FLAG_BORDER, FLAG_COAST, FLAG_EDGE, buildRaster, mercY, type Raster } from './raster'

export type { LatLon }

/** The part of the world the map shows. Must match scripts/build-relief.mjs. */
export const WORLD_SOUTH = -58
export const WORLD_NORTH = 84
const WORLD_BOX: MultiPoint = { type: 'MultiPoint', coordinates: [[-180, WORLD_SOUTH], [180, WORLD_NORTH]] }
const HIDDEN = ['010'] // Antarctica: unusable on Mercator

/** Map cells across the world ("Classic" pixel size, chosen by the owner 2026-12-02). */
export const GRID_WIDTH = 2048
/** How long the guess→answer line takes to draw on reveal. */
export const LINE_DRAW_MS = 700
/** Discovery flash: gold on/off steps (a pixel-art blink rather than a fade). */
const FLASH_STEPS = 6
const FLASH_STEP_MS = 170

/** Highlight colours: accent = gold, a = rose, b = lilac, trail = Border Run's earlier stops (green). */
export type Tone = 'accent' | 'a' | 'b' | 'trail'
/** Screen space the floating panel covers, so framing uses only the visible part of the map. */
export type Insets = { top: number; right: number; bottom: number; left: number }

type G = Selection<SVGGElement, unknown, null, undefined>
type P = Selection<SVGPathElement, unknown, null, undefined>

const RELIEF_URL = `${import.meta.env.BASE_URL}map/relief.png`
/** 4×4 ordered-dither thresholds, for banding and shading. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
/** A colour packed for a Uint32 view of ImageData (little-endian RGBA). */
const pack = (r: number, g: number, b: number) => ((255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0

const reducedMotion = () => {
  // Same rule as app/motion.ts (the map can't import from app/): the in-game setting wins over the device's.
  const pref = document.documentElement.dataset.motion
  return pref === 'reduce' || (pref !== 'full' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
}

/** Build the grid in a worker when possible (it takes a few hundred ms), else inline. */
function loadRaster(): Promise<Raster> {
  const request = { topology: worldHi, width: GRID_WIDTH, south: WORLD_SOUTH, north: WORLD_NORTH, hidden: HIDDEN }
  try {
    const worker = new Worker(new URL('./raster.worker.ts', import.meta.url), { type: 'module' })
    return new Promise<Raster>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<Raster>) => {
        resolve(e.data)
        worker.terminate()
      }
      worker.onerror = (e) => {
        worker.terminate()
        reject(e)
      }
      worker.postMessage(request)
    }).catch(() => inlineRaster())
  } catch {
    return inlineRaster()
  }
}
async function inlineRaster(): Promise<Raster> {
  const { ATLAS_HI } = await import('../engine/geo')
  return buildRaster(ATLAS_HI.land.features.filter((f) => f.geometry && !HIDDEN.includes(String(f.id))), GRID_WIDTH, WORLD_SOUTH, WORLD_NORTH)
}

export class WorldMap {
  /** Game mode: a click drops a pin. */
  pickEnabled = false
  onPick?: (p: LatLon) => void
  /** Atlas mode: a click on a country (null = sea). */
  onCountryClick?: (numeric: string | null, at: { x: number; y: number }) => void
  /** Atlas mode: the country under the mouse (null = sea / left the map). */
  onCountryHover?: (numeric: string | null, at: { x: number; y: number }) => void

  private host: HTMLElement
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private overlayRoot: G
  private gapLine: P
  private trailLine: P
  private pinLayer: HTMLDivElement
  private guessPin: HTMLDivElement | null = null
  private answerPin: HTMLDivElement | null = null
  /** Border Run: numbered stops along a dashed trail (screen-space markers). */
  private trail: { p: LatLon; el: HTMLDivElement }[] = []

  // The pixel grid and its painted image.
  private raster: Raster | null = null
  private image: HTMLCanvasElement | null = null
  private imageCtx: CanvasRenderingContext2D | null = null
  private pixels: ImageData | null = null
  private px32: Uint32Array | null = null
  /** Relief shading level per cell (0 = lit … 3 = deep shadow). */
  private shade: Uint8Array | null = null
  private indexOf = new Map<string, number>()

  private projection = geoMercator()
  private path = geoPath(this.projection)
  private zoomer: ZoomBehavior<HTMLElement, unknown>
  private t: ZoomTransform = zoomIdentity
  private discovered: ReadonlySet<string> = new Set()
  private highlightTone = new Map<string, Tone>()
  private flashing = new Set<string>()
  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 }

  private w = 0
  private h = 0
  private dpr = 1
  /** Projected top and height of the world box at k = 1 (its width is the host width). */
  private worldY = 0
  private worldH = 0
  private guess: LatLon | null = null
  private answer: LatLon | null = null
  private ro: ResizeObserver
  private lineAnim = 0
  private hoverFrame = 0
  private frame = 0

  constructor(host: HTMLElement) {
    this.host = host
    const hostSel = select(host)
    this.canvas = hostSel.append('canvas').attr('class', 'world-map').attr('role', 'img').attr('aria-label', 'World map').node()!
    this.ctx = this.canvas.getContext('2d')!

    const overlay = hostSel.append('svg').attr('class', 'map-overlay').attr('aria-hidden', 'true')
    this.overlayRoot = overlay.append('g')
    this.gapLine = this.overlayRoot.append('path').attr('class', 'gap-line')
    this.trailLine = this.overlayRoot.append('path').attr('class', 'trail-line')
    this.pinLayer = hostSel.append('div').attr('class', 'pin-layer').node()!

    this.zoomer = zoom<HTMLElement, unknown>().on('zoom', (e: D3ZoomEvent<HTMLElement, unknown>) => this.onZoom(e.transform))
    // Taps/clicks place pins or open country cards, so turn off double-click / double-tap zoom.
    hostSel.call(this.zoomer).on('dblclick.zoom', null)
    hostSel.on('click', (e: MouseEvent) => this.handleClick(e))
    hostSel.on('pointermove', (e: PointerEvent) => this.handleHover(e))
    hostSel.on('pointerleave', () => this.onCountryHover?.(null, { x: 0, y: 0 }))

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.resize()
    void loadRaster().then((r) => this.ready(r))
  }

  // ---------- Public API ----------

  /** Which countries (ISO numeric) are discovered; the rest of the collectible ones are fogged. */
  setDiscovered(numerics: ReadonlySet<string>) {
    const before = this.discovered
    this.discovered = numerics
    if (!this.raster) return
    // Only countries whose state changed are repainted.
    for (const n of before) if (!numerics.has(n)) this.paintCountry(n)
    for (const n of numerics) if (!before.has(n)) this.paintCountry(n)
    this.requestDraw()
  }

  /** Blink countries gold a few times — used when they're newly discovered. */
  flash(numerics: string[]) {
    const steps = reducedMotion() ? 1 : FLASH_STEPS
    const stepMs = reducedMotion() ? 900 : FLASH_STEP_MS
    for (let s = 0; s <= steps; s++) {
      window.setTimeout(() => {
        for (const n of numerics) {
          if (s < steps && s % 2 === 0) this.flashing.add(n)
          else this.flashing.delete(n)
          this.paintCountry(n)
        }
        this.requestDraw()
      }, s * stepMs)
    }
  }

  /** Screen area covered by floating UI; the home view and zooms frame the rest. */
  setInsets(insets: Insets) {
    const changed = (Object.keys(insets) as (keyof Insets)[]).some((k) => Math.abs(insets[k] - this.insets[k]) > 1)
    if (!changed) return
    this.insets = insets
    this.updateExtents()
  }

  setGuess(p: LatLon | null) {
    this.guess = p
    this.guessPin?.remove()
    this.guessPin = p ? this.makePin('pin-guess pin-drop', '<span class="pin-head"></span><span class="pin-stick"></span>') : null
    this.answerPin && this.pinLayer.appendChild(this.answerPin) // keep the answer on top
    this.placeOverlay()
  }

  /**
   * Highlight countries (ISO numeric). A single country is framed by zooming to it unless `focus: false`;
   * `fill` is how much of the view it fills (smaller shows more of its surroundings).
   */
  highlight(items: { id: string; tone?: Tone }[], { focus = true, fill = 0.45 } = {}) {
    const before = this.highlightTone
    this.highlightTone = new Map(items.map(({ id, tone = 'accent' }) => [id, tone]))
    if (this.raster) {
      for (const [id, tone] of before) if (this.highlightTone.get(id) !== tone) this.paintCountry(id)
      for (const [id, tone] of this.highlightTone) if (before.get(id) !== tone) this.paintCountry(id)
      this.requestDraw()
    }
    const shape = items.length === 1 ? shapeOf(items[0].id) : undefined
    if (focus && shape) this.focusBounds(this.path.bounds(mainland(shape)), fill, 900)
  }

  /** Frame these countries' main landmasses together (ISO numeric), filling `fill` of the visible area. */
  frameCountries(numerics: string[], fill = 0.85, ms = 900) {
    const boxes = numerics.flatMap((id) => {
      const shape = shapeOf(id)
      return shape ? [this.path.bounds(mainland(shape))] : []
    })
    if (!boxes.length) return
    this.focusBounds(
      [
        [Math.min(...boxes.map((b) => b[0][0])), Math.min(...boxes.map((b) => b[0][1]))],
        [Math.max(...boxes.map((b) => b[1][0])), Math.max(...boxes.map((b) => b[1][1]))],
      ],
      fill,
      ms,
    )
  }

  /** Border Run: a dashed trail through these points, each marked with its stop number (last = current). */
  setTrail(points: LatLon[]) {
    this.trail.forEach((t) => t.el.remove())
    this.trail = points.map((p, i) => ({
      p,
      el: this.makePin(`trail-stop${i === points.length - 1 ? ' now' : ''}`, `${i + 1}`),
    }))
    this.trailLine.attr('d', points.length > 1 ? this.path({ type: 'LineString', coordinates: points.map((p) => [p.lon, p.lat]) }) : null)
    this.placeOverlay()
  }

  /**
   * Reveal the answer. With a guess on the map, a dashed great-circle line draws
   * from the guess to the answer, and the answer pin pops in when it arrives.
   */
  showAnswer(p: LatLon, { focus = true, animate = true } = {}) {
    this.answer = p
    this.answerPin?.remove()
    cancelAnimationFrame(this.lineAnim)
    const g = this.guess
    const drawMs = g && animate && !reducedMotion() ? LINE_DRAW_MS : 0
    this.answerPin = this.makePin('pin-answer pin-pop', '<span class="answer-ring"></span>')
    this.answerPin.firstElementChild!.setAttribute('style', `animation-delay: ${drawMs}ms`)

    const drawTo = (t: number) => {
      if (!g) return this.gapLine.attr('d', null)
      const end = geoInterpolate([g.lon, g.lat], [p.lon, p.lat])(t)
      this.gapLine.attr('d', this.path({ type: 'LineString', coordinates: [[g.lon, g.lat], end] }))
    }
    if (drawMs) {
      const start = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / drawMs)
        drawTo(1 - (1 - t) ** 2)
        if (t < 1) this.lineAnim = requestAnimationFrame(step)
      }
      drawTo(0)
      this.lineAnim = requestAnimationFrame(step)
    } else drawTo(1)

    this.placeOverlay()
    if (focus) this.focusPoints(g ? [g, p] : [p])
  }

  /** Clear pins and highlights and glide back to the whole-world view. */
  reset() {
    this.setTrail([])
    this.answer = null
    this.answerPin?.remove()
    this.answerPin = null
    cancelAnimationFrame(this.lineAnim)
    this.gapLine.attr('d', null)
    this.highlight([], { focus: false })
    this.setGuess(null)
    this.goHome(600)
  }

  goHome(ms = 600) {
    select(this.host).transition().duration(ms).call(this.zoomer.transform, this.homeTransform())
  }

  zoomBy(factor: number) {
    select(this.host).transition().duration(250).call(this.zoomer.scaleBy, factor)
  }

  // ---------- Painting the pixel image ----------

  private ready(r: Raster) {
    this.raster = r
    r.numerics.forEach((n, i) => n && this.indexOf.set(n, i))
    this.image = document.createElement('canvas')
    this.image.width = r.W
    this.image.height = r.H
    this.imageCtx = this.image.getContext('2d')!
    this.pixels = this.imageCtx.createImageData(r.W, r.H)
    this.px32 = new Uint32Array(this.pixels.data.buffer)
    this.shade = new Uint8Array(r.W * r.H)
    this.paintSea()
    this.paintAllLand()
    this.requestDraw()
    this.loadRelief()
  }

  private paintAllLand() {
    const r = this.raster!
    for (let idx = 1; idx < r.numerics.length; idx++) this.paintIndex(idx, false)
    this.imageCtx!.putImageData(this.pixels!, 0, 0)
  }

  /** Relief shading, quantised to four levels with ordered dither for a pixel-art look. */
  private loadRelief() {
    const img = new Image()
    img.onload = () => {
      const r = this.raster!
      const c = document.createElement('canvas')
      c.width = r.W
      c.height = r.H
      const cx = c.getContext('2d', { willReadFrequently: true })!
      cx.drawImage(img, 0, 0, r.W, r.H)
      const d = cx.getImageData(0, 0, r.W, r.H).data
      for (let i = 0; i < r.W * r.H; i++) {
        if (!r.ids[i] || !d[i * 4 + 3]) continue
        const x = i % r.W
        const y = (i / r.W) | 0
        this.shade![i] = Math.min(3, Math.floor((1 - d[i * 4] / 255) * 6 + BAYER[(y & 3) * 4 + (x & 3)]))
      }
      this.paintAllLand()
      this.requestDraw()
    }
    img.src = RELIEF_URL
  }

  /** Sea: dithered depth bands along the coasts, open sea, and a faint dashed graticule. */
  private paintSea() {
    const r = this.raster!
    const bands = PIXEL.sea.map((h) => pack(...rgb(h)))
    const grat = pack(...rgb(PIXEL.graticule))
    const top = mercY(WORLD_NORTH)
    const span = top - mercY(WORLD_SOUTH)
    const latRows = new Set([-30, 0, 30, 60].map((lat) => Math.round(((top - mercY(lat)) / span) * r.H)))
    const lonStep = r.W / 12
    for (let i = 0; i < r.W * r.H; i++) {
      if (r.ids[i]) continue
      const x = i % r.W
      const y = (i / r.W) | 0
      const dither = BAYER[(y & 3) * 4 + (x & 3)]
      const band = Math.min(bands.length - 1, Math.floor((r.dist[i] - 1 + dither * 1.2) / 1.6))
      const onLine = (latRows.has(y) && x % 4 < 2) || (Math.round(x % lonStep) === 0 && y % 4 < 2)
      this.px32![i] = onLine && band === bands.length - 1 ? grat : bands[band]
    }
  }

  /** Repaint one country (ISO numeric) and push the changed rectangle to the image. */
  private paintCountry(numeric: string, push = true) {
    const idx = this.indexOf.get(numeric)
    if (idx !== undefined) this.paintIndex(idx, push)
  }

  private paintIndex(idx: number, push = true) {
    const r = this.raster
    if (!r || !this.px32 || !this.shade) return
    const numeric = r.numerics[idx]
    const tone = this.highlightTone.get(numeric)
    const flashing = this.flashing.has(numeric)
    const fogged = !tone && !flashing && isCollectible(numeric) && !this.discovered.has(numeric)
    const baseHex = flashing ? PIXEL.highlight.accent : tone ? PIXEL.highlight[tone] : LAND_COLORS[fogged ? 'unexplored' : toneOf(numeric)]
    const outlined = !!(tone && tone !== 'trail') || flashing
    const outline = pack(...rgb(PIXEL.outline))
    const coast = pack(...rgb(PIXEL.coast))
    // The 4 shade levels × (border pixel or not), for the base colour and the fog hatch.
    const lut = ([cr, cg, cb]: [number, number, number]) =>
      PIXEL.shade.flatMap((s) => [pack(cr * s, cg * s, cb * s), pack(cr * s * PIXEL.border, cg * s * PIXEL.border, cb * s * PIXEL.border)])
    const baseLut = lut(rgb(baseHex))
    const hatchLut = lut(rgb(PIXEL.fogHatch))
    for (let k = r.start[idx]; k < r.start[idx + 1]; k++) {
      const i = r.order[k]
      const f = r.flags[i]
      if (outlined && f & FLAG_EDGE) {
        this.px32[i] = outline
        continue
      }
      if (f & FLAG_COAST) {
        this.px32[i] = coast
        continue
      }
      const hatched = fogged && ((i % r.W) + ((i / r.W) | 0)) % 4 === 0
      this.px32[i] = (hatched ? hatchLut : baseLut)[this.shade[i] * 2 + (f & FLAG_BORDER ? 1 : 0)]
    }
    if (push) {
      const b = idx * 4
      const x0 = r.bbox[b]
      if (x0 >= 0) this.imageCtx!.putImageData(this.pixels!, 0, 0, x0, r.bbox[b + 1], r.bbox[b + 2] - x0 + 1, r.bbox[b + 3] - r.bbox[b + 1] + 1)
    }
  }

  // ---------- Drawing ----------

  private requestDraw() {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      this.draw()
    })
  }

  /** One frame: the painted image, scaled nearest-neighbour into place. */
  private draw() {
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    if (!this.image || !this.raster) return
    const cell = (this.t.k * this.w) / this.raster.W
    // Below one screen pixel per cell, smooth (no shimmering coastlines); above, crisp pixels.
    ctx.imageSmoothingEnabled = cell * this.dpr < 1
    ctx.setTransform(
      this.dpr * cell,
      0,
      0,
      (this.dpr * this.t.k * this.worldH) / this.raster.H,
      this.dpr * this.t.x,
      this.dpr * (this.t.y + this.t.k * this.worldY),
    )
    ctx.drawImage(this.image, 0, 0)
  }

  private onZoom(t: ZoomTransform) {
    this.t = t
    this.placeOverlay()
    this.requestDraw()
  }

  private resize() {
    this.w = this.host.clientWidth
    this.h = this.host.clientHeight
    if (!this.w || !this.h) return
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    this.canvas.width = Math.round(this.w * this.dpr)
    this.canvas.height = Math.round(this.h * this.dpr)
    // At k = 1 the world spans the host's full width.
    this.projection.fitWidth(this.w, WORLD_BOX)
    const [[, y0], [, y1]] = this.path.bounds(WORLD_BOX)
    this.worldY = y0
    this.worldH = y1 - y0
    this.trailLine.attr('d', this.trail.length > 1 ? this.path({ type: 'LineString', coordinates: this.trail.map(({ p }) => [p.lon, p.lat]) }) : null)
    if (this.answer) this.showAnswer(this.answer, { focus: false, animate: false })
    this.updateExtents()
    select(this.host).call(this.zoomer.transform, this.homeTransform())
    this.requestDraw()
  }

  /** The visible part of the map (inside the insets). */
  private visibleRect() {
    const { top, right, bottom, left } = this.insets
    return { x: left, y: top, w: Math.max(100, this.w - left - right), h: Math.max(100, this.h - top - bottom) }
  }

  private homeTransform(): ZoomTransform {
    const v = this.visibleRect()
    const k = Math.min(v.w / this.w, v.h / this.worldH) * 0.98
    return zoomIdentity.translate(v.x + (v.w - this.w * k) / 2, v.y + (v.h - this.worldH * k) / 2 - this.worldY * k).scale(k)
  }

  private updateExtents() {
    if (!this.w) return
    const home = this.homeTransform()
    const { top, right, bottom, left } = this.insets
    const pad = 40 / home.k
    this.zoomer
      .extent([
        [0, 0],
        [this.w, this.h],
      ])
      .scaleExtent([home.k * 0.9, 40])
      .translateExtent([
        [-left / home.k - pad, this.worldY - top / home.k - pad],
        [this.w + right / home.k + pad, this.worldY + this.worldH + bottom / home.k + pad],
      ])
  }

  private makePin(classes: string, inner: string): HTMLDivElement {
    const el = document.createElement('div')
    el.className = 'pin'
    el.innerHTML = `<div class="pin-body ${classes}">${inner}</div>`
    this.pinLayer.appendChild(el)
    return el
  }

  /** Position pins and overlay paths in screen space for the live transform. */
  private placeOverlay() {
    const put = (el: HTMLDivElement | null, p: LatLon | null) => {
      if (!el || !p) return
      const xy = this.projection([p.lon, p.lat])
      if (!xy) return
      const [x, y] = this.t.apply(xy)
      el.style.transform = `translate(${x}px, ${y}px)`
    }
    put(this.guessPin, this.guess)
    put(this.answerPin, this.answer)
    for (const t of this.trail) put(t.el, t.p)
    this.overlayRoot.attr('transform', this.t.toString())
  }

  // ---------- Input ----------

  /** Screen point → lon/lat, or null outside the mapped area. */
  private locate(e: MouseEvent): LatLon | null {
    const [x, y] = this.t.invert(pointer(e, this.host))
    const ll = this.projection.invert?.([x, y])
    if (!ll || !ll.every(Number.isFinite)) return null
    if (ll[1] < WORLD_SOUTH || ll[1] > WORLD_NORTH || ll[0] < -180 || ll[0] > 180) return null
    return { lon: ll[0], lat: ll[1] }
  }

  /** The country drawn under a screen point (what the player sees), as ISO numeric. */
  private countryUnder(e: MouseEvent): string | null {
    const r = this.raster
    if (!r) return null
    const [x, y] = this.t.invert(pointer(e, this.host))
    const cx = Math.floor((x / this.w) * r.W)
    const cy = Math.floor(((y - this.worldY) / this.worldH) * r.H)
    if (cx < 0 || cy < 0 || cx >= r.W || cy >= r.H) return null
    return r.numerics[r.ids[cy * r.W + cx]] || null
  }

  private handleClick(e: MouseEvent) {
    if (this.pickEnabled) {
      const p = this.locate(e)
      if (!p) return
      this.setGuess(p)
      this.onPick?.(p)
    } else if (this.onCountryClick) {
      this.onCountryClick(this.countryUnder(e), { x: e.clientX, y: e.clientY })
    }
  }

  private handleHover(e: PointerEvent) {
    if (!this.onCountryHover || e.pointerType !== 'mouse' || e.buttons) return
    cancelAnimationFrame(this.hoverFrame)
    this.hoverFrame = requestAnimationFrame(() => this.onCountryHover?.(this.countryUnder(e), { x: e.clientX, y: e.clientY }))
  }

  private focusPoints(points: LatLon[]) {
    const xy = points.map((p) => this.projection([p.lon, p.lat])).filter((v): v is [number, number] => !!v)
    if (!xy.length) return
    const xs = xy.map((v) => v[0])
    const ys = xy.map((v) => v[1])
    this.focusBounds(
      [
        [Math.min(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.max(...ys)],
      ],
      0.45,
      1000,
    )
  }

  /** Zoom so the given projected box fills `fill` of the visible area, centred in it. */
  private focusBounds([[x0, y0], [x1, y1]]: [[number, number], [number, number]], fill: number, ms: number) {
    const v = this.visibleRect()
    const home = this.homeTransform()
    const span = Math.max((x1 - x0) / v.w, (y1 - y0) / v.h, 0.08 / home.k)
    const k = Math.min(12, Math.max(home.k, fill / span))
    const t = zoomIdentity
      .translate(v.x + v.w / 2, v.y + v.h / 2)
      .scale(k)
      .translate(-(x0 + x1) / 2, -(y0 + y1) / 2)
    select(this.host).transition().duration(ms).call(this.zoomer.transform, t)
  }
}
