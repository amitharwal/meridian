// Small DOM and formatting helpers shared by all screens.
export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

export const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US')

export function fmtKm(km: number): string {
  return km < 10 ? `${km.toFixed(1)} km` : `${fmtInt(km)} km`
}

export function fmtCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`
}

/** Pixel-art heart used for free-play lives. */
export function heartSvg(filled: boolean): string {
  return `<svg class="heart${filled ? '' : ' heart-empty'}" viewBox="0 0 7 6" aria-hidden="true" shape-rendering="crispEdges"><path d="M1 0h2v1h1V0h2v1h1v2H6v1H5v1H4v1H3V5H2V4H1V3H0V1h1z"/></svg>`
}

/** Animate a number in an element from `from` to `to`. */
export function countUp(el: HTMLElement, from: number, to: number, ms = 700, format: (n: number) => string = fmtInt) {
  const start = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms)
    const eased = 1 - (1 - t) ** 3
    el.textContent = format(from + (to - from) * eased)
    if (t < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/** Restart a one-shot CSS animation class on an element. */
export function replayClass(el: Element, cls: string) {
  el.classList.remove(cls)
  void (el as HTMLElement).offsetWidth
  el.classList.add(cls)
}
