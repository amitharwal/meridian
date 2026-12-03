// The title-screen scenery: pixel sky, sun (or moon and stars), drifting clouds, a
// hot-air balloon, pixel mountains and a forest line on the horizon. Purely decorative.
// The time of day follows the player's clock (or Settings → Sky) via <html data-sky>.
import type { Settings } from '../app/storage'
import { BALLOON, BALLOON_COLORS, CLOUD, CLOUD_COLORS, MOON, PINE, PINE_COLORS, SUN, ridge, sprite } from './pixel'

export type Sky = Exclude<Settings['sky'], 'auto'>

/** Local hour → time of day. */
export function skyFor(hour: number): Sky {
  if (hour >= 5 && hour < 9) return 'dawn'
  if (hour >= 9 && hour < 17) return 'day'
  if (hour >= 17 && hour < 20) return 'dusk'
  return 'night'
}

let skyPref: Settings['sky'] = 'auto'
/** Set the title sky; with no argument, re-checks the clock (the title screen calls this every second). */
export function applySky(pref: Settings['sky'] = skyPref) {
  skyPref = pref
  const sky = pref === 'auto' ? skyFor(new Date().getHours()) : pref
  if (document.documentElement.dataset.sky !== sky) document.documentElement.dataset.sky = sky
}

/** Fixed star positions (percent of the sky), so the night sky looks the same each visit. */
const STARS = Array.from({ length: 56 }, (_, i) => ({
  x: (i * 37.7 + ((i * i * 13) % 17)) % 100,
  y: ((i * 23.3 + ((i * 7) % 11) * 3) % 58) + 1,
  big: i % 9 === 0,
  twinkle: i % 4 === 0,
}))

const CLOUDS = [
  { left: 4, top: 6, w: 300, dur: 140, delay: -20 },
  { left: 38, top: 14, w: 380, dur: 180, delay: -90 },
  { left: 70, top: 3, w: 260, dur: 160, delay: -50 },
  { left: 86, top: 22, w: 220, dur: 200, delay: -140 },
]

export function sceneHtml(): string {
  const clouds = CLOUDS.map(
    (c) => `<div class="px-cloud" style="--x:${c.left}vw;top:${c.top}%;width:${c.w}px;animation-duration:${c.dur}s;animation-delay:${c.delay}s">${sprite(CLOUD, CLOUD_COLORS)}</div>`,
  ).join('')
  const pines = Array.from({ length: 70 }, (_, i) => {
    const size = 14 + ((i * 7) % 3) * 6
    return `<div class="px-pine" style="left:${(i * 1.47 + ((i * 13) % 7) * 0.2).toFixed(2)}%;width:${size}px">${sprite(PINE, PINE_COLORS)}</div>`
  }).join('')
  return `
  <div class="scene" aria-hidden="true">
    <div class="sky"></div>
    <div class="stars">${STARS.map((s) => `<i class="${s.big ? 'big' : ''}${s.twinkle ? ' tw' : ''}" style="left:${s.x.toFixed(1)}%;top:${s.y.toFixed(1)}%"></i>`).join('')}</div>
    <div class="px-sun">${sprite(SUN, { Y: '#ffd76a' })}</div>
    <div class="px-moon">${sprite(MOON, { M: '#f2f0d8', S: '#c9c6ad' })}</div>
    ${clouds}
    <svg class="mountains far" viewBox="0 0 400 60" preserveAspectRatio="none" shape-rendering="crispEdges"><path d="${ridge(400, 60, [0.12, 0.4, 0.63, 0.9])}"/></svg>
    <svg class="mountains near" viewBox="0 0 400 40" preserveAspectRatio="none" shape-rendering="crispEdges"><path d="${ridge(400, 40, [0.25, 0.55, 0.78, 0.02])}"/></svg>
    <div class="forest">${pines}</div>
    <div class="px-balloon">${sprite(BALLOON, BALLOON_COLORS)}<span class="burner"></span></div>
    <div class="ground"></div>
  </div>`
}
