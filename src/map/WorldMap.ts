// The one world map. It lives for the whole session (the atlas homepage and the
// game share it) and is the visual heart of the site.
//
// Projection: Mercator, showing latitudes WORLD_SOUTH…WORLD_NORTH (Antarctica is left out).
// Land: undiscovered countries are parchment ("unexplored"); discovered ones show
// natural colours (forest cover) — see landStyle.ts. Mountain shading comes from
// public/map/relief.png, pre-projected to exactly this view (scripts/build-relief.mjs).
//
// Performance (see CLAUDE.md): the land is a big SVG that is expensive to
// re-rasterize. During a gesture we only move the painted SVG with a CSS transform,
// hide it during scale changes (a canvas copy stands in) and re-render once when the
// motion ends ("commit"). Never animate anything inside the map SVG; pins, the
// guess line and discovery flashes live in the light screen-space overlay.
import { geoGraticule10, geoInterpolate, geoMercator, geoPath } from 'd3-geo'
import { pointer, select, type Selection } from 'd3-selection'
import 'd3-transition'
import { zoom, zoomIdentity, type D3ZoomEvent, type ZoomBehavior, type ZoomTransform } from 'd3-zoom'
import type { MultiPoint } from 'geojson'
import { ATLAS_HI as HI, ATLAS_LO as LO, countryAt, mainland, shapeOf, type CountryShape } from '../engine/geo'
import type { LatLon } from '../engine/types'
import { LAND_COLORS, LAND_TONES, groupByTone, type LandTone } from './landStyle'

export type { LatLon }

/** The part of the world the map shows. Must match scripts/build-relief.mjs. */
export const WORLD_SOUTH = -58
export const WORLD_NORTH = 84
const WORLD_BOX: MultiPoint = { type: 'MultiPoint', coordinates: [[-180, WORLD_SOUTH], [180, WORLD_NORTH]] }
const HIDDEN = new Set(['010']) // Antarctica: unusable on Mercator

const HI_DETAIL_ZOOM = 2.5
/** How long the guess→answer line takes to draw on reveal. */
export const LINE_DRAW_MS = 700
const GRATICULE = geoGraticule10()
/** Extra pre-rendered map around the visible area, so panning doesn't reveal blank sea. */
const OVERSCAN = 0.5

const RELIEF_URL = `${import.meta.env.BASE_URL}map/relief.png`
let reliefImage: Promise<HTMLImageElement | null> | null = null
const loadRelief = () =>
  (reliefImage ??= new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = RELIEF_URL
  }))

const visibleFeatures = (atlas: typeof HI) => (atlas.land.features as CountryShape[]).filter((f) => !HIDDEN.has(String(f.id)))
const VISIBLE = { hi: visibleFeatures(HI), lo: visibleFeatures(LO) }

type Detail = 'lo' | 'hi'
type G = Selection<SVGGElement, unknown, null, undefined>
type P = Selection<SVGPathElement, unknown, null, undefined>
/** Highlight colour: gold, or the two higher-or-lower colours. */
/** Highlight colours: accent = gold, a = rose, b = lilac, trail = Border Run's earlier stops (green). */
export type Tone = 'accent' | 'a' | 'b' | 'trail'
/** Screen space the floating panel covers, so framing uses only the visible part of the map. */
export type Insets = { top: number; right: number; bottom: number; left: number }

interface DetailPaths {
  land: string | null
  borders: string | null
  tones: Record<LandTone, string | null>
}
let mapCount = 0

export class WorldMap {
  /** Game mode: a click drops a pin. */
  pickEnabled = false
  onPick?: (p: LatLon) => void
  /** Atlas mode: a click on a country (null = sea). */
  onCountryClick?: (numeric: string | null, at: { x: number; y: number }) => void
  /** Atlas mode: the country under the mouse (null = sea / left the map). */
  onCountryHover?: (numeric: string | null, at: { x: number; y: number }) => void

  private host: HTMLElement
  private underlay: HTMLCanvasElement
  /** Highlighted countries for the canvas stand-in, so they don't vanish mid-zoom. */
  private hlUnderlay: HTMLCanvasElement
  /** Where the highlight canvas sits in map coordinates (it only covers the highlights' bounding box). */
  private hlOffset: [number, number] = [0, 0]
  private svg: Selection<SVGSVGElement, unknown, null, undefined>
  private root: G
  private layers: { landDef: P; graticule: P; tones: Record<LandTone, P>; relief: Selection<SVGImageElement, unknown, null, undefined>; borders: P }
  private highlightLayer: G
  private overlayRoot: G
  private flashLayer: G
  private gapLine: P
  private trailLine: P
  /** Border Run: numbered stops along a dashed trail (screen-space markers). */
  private trail: { p: LatLon; el: HTMLDivElement }[] = []
  private pinLayer: HTMLDivElement
  private guessPin: HTMLDivElement | null = null
  private answerPin: HTMLDivElement | null = null

  private projection = geoMercator()
  private path = geoPath(this.projection)
  private zoomer: ZoomBehavior<HTMLElement, unknown>
  /** Live transform (follows the gesture). */
  private t: ZoomTransform = zoomIdentity
  /** Transform the SVG content was last rendered at. */
  private committed: ZoomTransform = zoomIdentity
  private detail: Detail = 'lo'
  private paths = new Map<Detail, DetailPaths>()
  private discovered: ReadonlySet<string> = new Set()
  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 }

  private w = 0
  private h = 0
  /** Projected height of WORLD_BOX at k = 1 (its width is the host width). */
  private worldH = 0
  private guess: LatLon | null = null
  private answer: LatLon | null = null
  private highlighted: { country: CountryShape; tone: Tone }[] = []
  private ro: ResizeObserver
  private lineAnim = 0
  private hoverFrame = 0

  constructor(host: HTMLElement) {
    this.host = host
    const hostSel = select(host)

    this.underlay = hostSel.append('canvas').attr('class', 'map-underlay').attr('aria-hidden', 'true').node()!
    this.hlUnderlay = hostSel.append('canvas').attr('class', 'map-underlay').attr('aria-hidden', 'true').node()!
    this.svg = hostSel.append('svg').attr('class', 'world-map').attr('role', 'img').attr('aria-label', 'World map')

    // The land outline is defined once and reused: shallows band, relief clip, coastline.
    const uid = `wm${++mapCount}`
    const defs = this.svg.append('defs')
    const landDef = defs.append('path').attr('id', `${uid}-land`)
    defs.append('clipPath').attr('id', `${uid}-clip`).append('use').attr('href', `#${uid}-land`)
    this.root = this.svg.append('g')
    const graticule = this.root.append('path').attr('class', 'graticule')
    this.root.append('use').attr('class', 'shallows').attr('href', `#${uid}-land`)
    const tonesG = this.root.append('g').attr('class', 'land')
    const tones = Object.fromEntries(LAND_TONES.map((t) => [t, tonesG.append('path').attr('class', `land-${t}`)])) as Record<LandTone, P>
    const relief = this.root
      .append('image')
      .attr('class', 'relief')
      .attr('href', RELIEF_URL)
      .attr('preserveAspectRatio', 'none')
      .attr('clip-path', `url(#${uid}-clip)`)
    this.root.append('use').attr('class', 'coast').attr('href', `#${uid}-land`)
    const borders = this.root.append('path').attr('class', 'borders')
    this.layers = { landDef, graticule, tones, relief, borders }
    this.highlightLayer = this.root.append('g')

    const overlay = hostSel.append('svg').attr('class', 'map-overlay').attr('aria-hidden', 'true')
    this.overlayRoot = overlay.append('g')
    this.flashLayer = this.overlayRoot.append('g')
    this.gapLine = this.overlayRoot.append('path').attr('class', 'gap-line')
    this.trailLine = this.overlayRoot.append('path').attr('class', 'trail-line')
    this.pinLayer = hostSel.append('div').attr('class', 'pin-layer').node()!

    this.zoomer = zoom<HTMLElement, unknown>()
      .on('zoom', (e: D3ZoomEvent<HTMLElement, unknown>) => this.onZoom(e.transform))
      .on('end', () => this.commit())
    // Taps/clicks place pins or open country cards, so turn off double-click / double-tap zoom.
    hostSel.call(this.zoomer).on('dblclick.zoom', null)
    hostSel.on('click', (e: MouseEvent) => this.handleClick(e))
    hostSel.on('pointermove', (e: PointerEvent) => this.handleHover(e))
    hostSel.on('pointerleave', () => this.onCountryHover?.(null, { x: 0, y: 0 }))

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.resize()
  }

  // ---------- Public API ----------

  /** Which countries (ISO numeric) are discovered; the rest are drawn as unexplored. */
  setDiscovered(numerics: ReadonlySet<string>) {
    this.discovered = numerics
    this.paths.clear()
    this.drawLand()
    this.drawUnderlay()
    this.warmDetail()
  }

  /** Build the detailed outline in idle time so the first zoom-in doesn't stall. */
  private warmDetail() {
    const warm = () => this.pathsFor('hi')
    if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 2000 })
    else setTimeout(warm, 500)
  }

  /** Briefly flash countries gold — used when they're newly discovered. */
  flash(numerics: string[]) {
    for (const id of numerics) {
      const shape = shapeOf(id)
      if (!shape) continue
      const el = this.flashLayer.append('path').attr('class', 'discover-flash').attr('d', this.path(shape))
      window.setTimeout(() => el.remove(), 2200)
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
    this.highlighted = items.flatMap(({ id, tone = 'accent' }) => {
      const country = shapeOf(id)
      return country ? [{ country, tone }] : []
    })
    this.drawHighlights()
    if (focus && this.highlighted.length === 1) {
      this.focusBounds(this.path.bounds(mainland(this.highlighted[0].country)), fill, 900)
    }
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
    // Same rule as app/motion.ts (the map can't import from app/): the in-game setting wins over the device's.
    const pref = document.documentElement.dataset.motion
    const reduced = pref === 'reduce' || (pref !== 'full' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    const drawMs = g && animate && !reduced ? LINE_DRAW_MS : 0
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

  /** Clear pins and highlights and glide back to the whole-world view. */
  reset() {
    this.setTrail([])
    this.answer = null
    this.answerPin?.remove()
    this.answerPin = null
    cancelAnimationFrame(this.lineAnim)
    this.gapLine.attr('d', null)
    this.highlighted = []
    this.drawHighlights()
    this.setGuess(null)
    this.goHome(600)
  }

  goHome(ms = 600) {
    select(this.host).transition().duration(ms).call(this.zoomer.transform, this.homeTransform())
  }

  zoomBy(factor: number) {
    select(this.host).transition().duration(250).call(this.zoomer.scaleBy, factor)
  }

  // ---------- Rendering ----------

  private onZoom(t: ZoomTransform) {
    this.t = t
    const c = this.committed
    const r = t.k / c.k
    this.underlay.style.transform = `translate(${t.x}px, ${t.y}px) scale(${t.k})`
    this.hlUnderlay.style.transform = `${this.underlay.style.transform} translate(${this.hlOffset[0]}px, ${this.hlOffset[1]}px)`
    this.svg.style('transform', `translate(${t.x - r * c.x}px, ${t.y - r * c.y}px) scale(${r})`)
    // Any change of scale makes browsers (Firefox especially) re-rasterize the detailed
    // SVG every frame. While zooming, show only the canvas copy; the SVG stays for
    // pure pans (cheap) and reappears, re-rendered sharp, when the motion ends.
    const scaling = Math.abs(r - 1) > 0.001
    this.svg.style('visibility', scaling ? 'hidden' : 'visible')
    this.underlay.style.visibility = scaling ? 'visible' : 'hidden'
    this.hlUnderlay.style.visibility = this.underlay.style.visibility
    this.placeOverlay()
  }

  /** Re-render the SVG content at the current transform and drop the CSS stand-in. */
  private commit() {
    this.committed = this.t
    this.root.attr('transform', this.t.toString()).style('--k', String(this.t.k))
    this.svg.style('transform', null).style('visibility', null)
    this.underlay.style.transform = `translate(${this.t.x}px, ${this.t.y}px) scale(${this.t.k})`
    this.underlay.style.visibility = 'hidden'
    this.hlUnderlay.style.transform = `${this.underlay.style.transform} translate(${this.hlOffset[0]}px, ${this.hlOffset[1]}px)`
    this.hlUnderlay.style.visibility = 'hidden'
    const want = this.t.k >= HI_DETAIL_ZOOM ? 'hi' : 'lo'
    if (want !== this.detail) {
      this.detail = want
      this.drawLand()
    }
  }

  /** Path strings for a level of detail, computed once per size / discovery state. */
  private pathsFor(detail: Detail): DetailPaths {
    let p = this.paths.get(detail)
    if (!p) {
      const atlas = detail === 'hi' ? HI : LO
      const features = VISIBLE[detail]
      const groups = groupByTone(features, this.discovered)
      p = {
        land: this.path({ type: 'FeatureCollection', features }),
        borders: this.path(atlas.borders),
        tones: Object.fromEntries(
          LAND_TONES.map((t) => [t, groups[t].length ? this.path({ type: 'FeatureCollection', features: groups[t] }) : null]),
        ) as Record<LandTone, string | null>,
      }
      this.paths.set(detail, p)
    }
    return p
  }

  private drawLand() {
    const p = this.pathsFor(this.detail)
    this.layers.landDef.attr('d', p.land)
    for (const t of LAND_TONES) this.layers.tones[t].attr('d', p.tones[t])
    this.layers.borders.attr('d', p.borders)
  }

  private drawHighlights() {
    this.highlightLayer
      .selectAll('path')
      .data(this.highlighted)
      .join('path')
      .attr('class', (h) => `highlight tone-${h.tone}`)
      .attr('d', (h) => this.path(h.country))
    this.drawHighlightUnderlay()
  }

  /**
   * The highlights again on a canvas that travels with the underlay during zooms. It only
   * covers the highlights' bounding box: a world-sized canvas this sharp costs Firefox a
   * ~40 MB texture upload every time it appears.
   */
  private drawHighlightUnderlay() {
    const c = this.hlUnderlay
    const ctx = c.getContext('2d')
    if (!this.w || !ctx) return
    if (!this.highlighted.length) {
      c.width = c.height = 1
      return
    }
    const boxes = this.highlighted.map((h) => this.path.bounds(h.country))
    const pad = 2
    const x0 = Math.floor(Math.min(...boxes.map((b) => b[0][0]))) - pad
    const y0 = Math.floor(Math.min(...boxes.map((b) => b[0][1]))) - pad
    const x1 = Math.ceil(Math.max(...boxes.map((b) => b[1][0]))) + pad
    const y1 = Math.ceil(Math.max(...boxes.map((b) => b[1][1]))) + pad
    // Sharp enough for a few-fold zoom, capped so a Russia-sized highlight stays a modest canvas.
    const res = Math.min(6, 2400 / Math.max(1, x1 - x0, y1 - y0))
    c.width = Math.max(1, Math.round((x1 - x0) * res))
    c.height = Math.max(1, Math.round((y1 - y0) * res))
    c.style.width = `${x1 - x0}px`
    c.style.height = `${y1 - y0}px`
    this.hlOffset = [x0, y0]
    ctx.setTransform(res, 0, 0, res, -x0 * res, -y0 * res)
    const css = getComputedStyle(this.host)
    const fill: Record<Tone, string> = {
      accent: css.getPropertyValue('--gold').trim() || '#ffd25e',
      a: css.getPropertyValue('--rose').trim() || '#ff6b8a',
      b: css.getPropertyValue('--lilac').trim() || '#b49cff',
      trail: css.getPropertyValue('--land-forest4').trim() || '#4c9c63',
    }
    const path = geoPath(this.projection, ctx)
    for (const h of this.highlighted) {
      ctx.beginPath()
      path(h.country)
      ctx.fillStyle = fill[h.tone]
      ctx.globalAlpha = 0.92
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.strokeStyle = h.tone === 'trail' ? fill.trail : '#ffffff'
      ctx.lineWidth = 0.6
      ctx.stroke()
    }
    this.hlUnderlay.style.transform = `${this.underlay.style.transform} translate(${x0}px, ${y0}px)`
  }


  private resize() {
    this.w = this.host.clientWidth
    this.h = this.host.clientHeight
    if (!this.w || !this.h) return
    const mx = this.w * OVERSCAN
    const my = this.h * OVERSCAN
    this.svg
      .attr('viewBox', `${-mx} ${-my} ${this.w + 2 * mx} ${this.h + 2 * my}`)
      .style('left', `${-mx}px`)
      .style('top', `${-my}px`)
      .style('width', `${this.w + 2 * mx}px`)
      .style('height', `${this.h + 2 * my}px`)
      .style('transform-origin', `${mx}px ${my}px`)

    // At k = 1 the world spans the host's full width, top-aligned.
    this.projection.fitWidth(this.w, WORLD_BOX)
    const [[, y0], [, y1]] = this.path.bounds(WORLD_BOX)
    this.worldH = y1 - y0

    this.paths.clear()
    this.drawUnderlay()
    this.drawHighlightUnderlay()
    this.warmDetail()

    this.layers.graticule.attr('d', this.path(GRATICULE))
    this.layers.relief.attr('x', 0).attr('y', 0).attr('width', this.w).attr('height', this.worldH)
    this.drawLand()
    this.drawHighlights()
    if (this.answer) this.showAnswer(this.answer, { focus: false, animate: false })
    this.updateExtents()
    select(this.host).call(this.zoomer.transform, this.homeTransform())
    this.commit()
  }

  /** The area not covered by floating UI. */
  private visibleRect() {
    const { top, right, bottom, left } = this.insets
    return { x: left, y: top, w: Math.max(100, this.w - left - right), h: Math.max(100, this.h - top - bottom) }
  }

  /** Whole world, fitted into the visible area. */
  private homeTransform(): ZoomTransform {
    const v = this.visibleRect()
    const k = Math.min(v.w / this.w, v.h / this.worldH) * 0.98
    return zoomIdentity.translate(v.x + (v.w - this.w * k) / 2, v.y + (v.h - this.worldH * k) / 2).scale(k)
  }

  /** Zoom limits and pan bounds, allowing the world to sit in the visible area at the home zoom. */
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
        [-left / home.k - pad, -top / home.k - pad],
        [this.w + right / home.k + pad, this.worldH + bottom / home.k + pad],
      ])
  }

  /** The canvas stand-in shown during zooms: same colours and relief, drawn once. */
  private drawUnderlay() {
    if (!this.w) return
    // Drawn at extra resolution so it still looks decent while scaled up mid-zoom.
    const res = Math.min(3, (window.devicePixelRatio || 1) * 1.5)
    const c = this.underlay
    c.width = Math.round(this.w * res)
    c.height = Math.round(this.worldH * res)
    c.style.width = `${this.w}px`
    c.style.height = `${this.worldH}px`
    const ctx = c.getContext('2d')
    if (!ctx) return
    const css = getComputedStyle(this.host)
    const color = (t: LandTone) => css.getPropertyValue(`--land-${t}`).trim() || LAND_COLORS[t]
    const path = geoPath(this.projection, ctx)
    const groups = groupByTone(VISIBLE.lo, this.discovered)
    const paint = (relief: HTMLImageElement | null) => {
      ctx.setTransform(res, 0, 0, res, 0, 0)
      ctx.clearRect(0, 0, this.w, this.worldH)
      for (const t of LAND_TONES) {
        ctx.beginPath()
        path({ type: 'FeatureCollection', features: groups[t] })
        ctx.fillStyle = color(t)
        ctx.fill()
      }
      if (relief) {
        ctx.save()
        ctx.beginPath()
        path({ type: 'FeatureCollection', features: VISIBLE.lo })
        ctx.clip()
        ctx.globalCompositeOperation = 'multiply'
        ctx.drawImage(relief, 0, 0, this.w, this.worldH)
        ctx.restore()
      }
      ctx.beginPath()
      path(LO.borders)
      ctx.strokeStyle = 'rgba(4,11,21,0.55)'
      ctx.lineWidth = 0.6
      ctx.stroke()
      ctx.beginPath()
      path({ type: 'FeatureCollection', features: VISIBLE.lo })
      ctx.strokeStyle = css.getPropertyValue('--neon').trim() || '#5cf2c0'
      ctx.globalAlpha = 0.75
      ctx.lineWidth = 1.1
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    paint(null)
    void loadRelief().then((img) => img && paint(img))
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

  /** Screen point → lon/lat, or null outside the mapped area. */
  private locate(e: MouseEvent): LatLon | null {
    const [x, y] = this.t.invert(pointer(e, this.host))
    const ll = this.projection.invert?.([x, y])
    if (!ll || !ll.every(Number.isFinite)) return null
    if (ll[1] < WORLD_SOUTH || ll[1] > WORLD_NORTH || ll[0] < -180 || ll[0] > 180) return null
    return { lon: ll[0], lat: ll[1] }
  }

  private handleClick(e: MouseEvent) {
    const p = this.locate(e)
    if (this.pickEnabled) {
      if (!p) return
      this.setGuess(p)
      this.onPick?.(p)
    } else if (this.onCountryClick) {
      this.onCountryClick(p ? countryAt(p) : null, { x: e.clientX, y: e.clientY })
    }
  }

  private handleHover(e: PointerEvent) {
    if (!this.onCountryHover || e.pointerType !== 'mouse' || e.buttons) return
    cancelAnimationFrame(this.hoverFrame)
    this.hoverFrame = requestAnimationFrame(() => {
      const p = this.locate(e)
      this.onCountryHover?.(p ? countryAt(p) : null, { x: e.clientX, y: e.clientY })
    })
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
