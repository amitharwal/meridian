// The app shell. One world map lives for the whole session; on top of it:
//   • the pixel-art title scene (title mode),
//   • a `.screen` layer each screen renders into (title / atlas / game),
//   • a map area for overlays (flag cards, compare cards, country cards),
//   • a full-screen dialog layer, and a CRT scanline overlay for the retro look.
// Screens tell the shell which of their elements cover the map (`frameMapAround`),
// so the map frames the world — and any zoom — in the space left between them.
import { WorldMap, type Insets } from '../map/WorldMap'
import { sceneHtml } from './scene'
import { installClickSounds } from './sound'

export type Mode = 'title' | 'atlas' | 'game'

export interface Shell {
  root: HTMLElement
  map: WorldMap
  /** Screens render their UI here. */
  screen: HTMLElement
  /** Dims the map behind stage overlays. */
  veil: HTMLElement
  /** Overlay area over the visible part of the map (flag cards, compare cards…). */
  stage: HTMLElement
  /** Small floating cards over the map (country card). */
  cards: HTMLElement
  tooltip: HTMLElement
  /** Full-screen dialog layer (results, free-play routes). */
  overlay: HTMLElement
  setMode(mode: Mode): void
  /** Keep the map's framing clear of these elements (re-measured on resize). */
  frameMapAround(sides: Partial<Record<keyof Insets, HTMLElement>>): void
}

export function createShell(app: HTMLElement): Shell {
  app.innerHTML = `
  <div class="app" data-mode="title">
    <div class="map-host"></div>
    ${sceneHtml()}
    <div class="board-veil" hidden></div>
    <div class="map-area">
      <div class="board-stage"></div>
      <div class="map-cards"></div>
      <div class="map-tools">
        <button class="px-btn zoom-in" aria-label="Zoom in">+</button>
        <button class="px-btn zoom-out" aria-label="Zoom out">−</button>
        <button class="px-btn zoom-home" aria-label="Whole world">⌂</button>
      </div>
    </div>
    <div class="screen"></div>
    <div class="tooltip" role="tooltip" hidden></div>
    <div class="overlay" hidden></div>
    <div class="crt" aria-hidden="true"></div>
  </div>`

  const $ = <T extends HTMLElement>(sel: string) => app.querySelector<T>(sel)!
  const root = $('.app')
  installClickSounds(root)
  const map = new WorldMap($('.map-host'))
  let sides: Partial<Record<keyof Insets, HTMLElement>> = {}

  const layout = () => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const r = (el?: HTMLElement) => (el && el.offsetParent !== null ? el.getBoundingClientRect() : null)
    const top = r(sides.top)
    const bottom = r(sides.bottom)
    const left = r(sides.left)
    const right = r(sides.right)
    const insets: Insets = {
      top: top ? top.bottom + 8 : 0,
      bottom: bottom ? vh - bottom.top + 8 : 0,
      left: left ? left.right + 8 : 0,
      right: right ? vw - right.left + 8 : 0,
    }
    map.setInsets(insets)
    for (const [k, v] of Object.entries(insets)) root.style.setProperty(`--vis-${k}`, `${v}px`)
  }
  const ro = new ResizeObserver(layout)
  window.addEventListener('resize', layout)

  $('.zoom-in').addEventListener('click', () => map.zoomBy(2))
  $('.zoom-out').addEventListener('click', () => map.zoomBy(0.5))
  $('.zoom-home').addEventListener('click', () => map.goHome())

  return {
    root,
    map,
    screen: $('.screen'),
    veil: $('.board-veil'),
    stage: $('.board-stage'),
    cards: $('.map-cards'),
    tooltip: $('.tooltip'),
    overlay: $('.overlay'),
    setMode(mode) {
      root.dataset.mode = mode
    },
    frameMapAround(next) {
      ro.disconnect()
      sides = next
      for (const el of Object.values(sides)) if (el) ro.observe(el)
      layout()
      requestAnimationFrame(layout)
    },
  }
}
