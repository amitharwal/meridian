// The title-screen scenery: pixel sky, sun, drifting clouds, a hot-air balloon,
// pixel mountains and a forest line on the horizon. Purely decorative.
import { BALLOON, BALLOON_COLORS, CLOUD, CLOUD_COLORS, PINE, PINE_COLORS, SUN, ridge, sprite } from './pixel'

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
    <div class="px-sun">${sprite(SUN, { Y: '#ffd76a' })}</div>
    ${clouds}
    <svg class="mountains far" viewBox="0 0 400 60" preserveAspectRatio="none" shape-rendering="crispEdges"><path d="${ridge(400, 60, [0.12, 0.4, 0.63, 0.9])}"/></svg>
    <svg class="mountains near" viewBox="0 0 400 40" preserveAspectRatio="none" shape-rendering="crispEdges"><path d="${ridge(400, 40, [0.25, 0.55, 0.78, 0.02])}"/></svg>
    <div class="forest">${pines}</div>
    <div class="px-balloon">${sprite(BALLOON, BALLOON_COLORS)}</div>
    <div class="ground"></div>
  </div>`
}
