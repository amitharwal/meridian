// The daily's route bar in the HUD: one square per stop along a dashed trail,
// finished stops in their grade colour, and the balloon hopping to the current stop.
import type { Grade } from '../../engine/types'

const W = 240
const Y = 38
const BALLOON =
  '<rect x="-5" y="0" width="10" height="2" class="rb-env"/><rect x="-7" y="2" width="14" height="8" class="rb-env"/><rect x="-5" y="10" width="10" height="2" class="rb-env"/>' +
  '<rect x="-1" y="0" width="2" height="12" class="rb-stripe"/><rect x="-4" y="12" width="1" height="4" class="rb-rope"/><rect x="3" y="12" width="1" height="4" class="rb-rope"/><rect x="-3" y="16" width="6" height="4" class="rb-basket"/>'

/** SVG for `stops` stops with the player at `current` (1-based); `grades` are the finished stops'. */
export function routeHtml(stops: number, current: number, grades: Grade[], animate: boolean): string {
  const step = (W - 32) / Math.max(1, stops - 1)
  const xs = Array.from({ length: stops }, (_, i) => 16 + i * step)
  const leg = (i: number) => `Q ${(xs[i] + xs[i + 1]) / 2} ${i % 2 ? Y - 8 : Y + 8} ${xs[i + 1]} ${Y}`
  const trail = `M${xs[0]} ${Y} ${xs.slice(0, -1).map((_, i) => leg(i)).join(' ')}`
  const walked = current > 1 ? `M${xs[0]} ${Y} ${xs.slice(0, current - 1).map((_, i) => leg(i)).join(' ')}` : ''
  const squares = xs
    .map((x, i) => {
      const g = grades[i]
      const cls = g ? `rs-${g === 'PERFECT' ? 'great' : g.toLowerCase()}` : i === current - 1 ? 'rs-now' : 'rs-todo'
      return `<rect x="${x - 7}" y="${Y - 7}" width="14" height="14" class="rs ${cls}"/><text x="${x}" y="${Y + 4}" class="rs-n ${cls}">${i + 1}</text>`
    })
    .join('')
  const hop = animate && current > 1 ? ` style="--hop:${step}px"` : ''
  return `<svg class="route-svg" viewBox="0 0 ${W} 52" aria-hidden="true" shape-rendering="crispEdges">
    <path d="${trail}" class="rt-trail"/>${walked ? `<path d="${walked}" class="rt-walked"/>` : ''}
    ${squares}
    <g transform="translate(${xs[current - 1]} 4)"><g class="route-balloon${hop ? ' hop' : ''}"${hop}>${BALLOON}</g></g>
  </svg>`
}
