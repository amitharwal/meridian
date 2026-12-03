// The passport: every stamp (achievement), inked when earned, with how to earn the rest.
// Also the in-game "New stamp" toast. Stamp rules live in engine/achievements.ts.
import { getStamps } from '../app/storage'
import { STAMPS, type Stamp } from '../engine/achievements'
import { keyToDate } from '../engine/daily'
import { esc } from './dom'
import type { Shell } from './shell'
import { sfx } from './sound'

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const TILT = [-8, 5, -3, 7, -6, 3]

/** The round inked seal for a stamp. */
export function sealHtml(s: Stamp, i = 0): string {
  return `<span class="pp-seal" style="color:${s.color};--r:${TILT[i % TILT.length]}deg"><svg viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true"><path d="${s.icon}"/></svg></span>`
}

export function openPassport(shell: Shell) {
  const earned = getStamps()
  const count = STAMPS.filter((s) => earned[s.id]).length
  const overlay = shell.overlay
  overlay.hidden = false
  overlay.innerHTML = `
    <section class="px-panel passport-panel rise" role="dialog" aria-label="Passport">
      <header class="panel-head">
        <h2>Passport</h2>
        <span class="pp-count">${count} / ${STAMPS.length} stamps</span>
        <button class="px-icon close" aria-label="Close">✕</button>
      </header>
      <ul class="pp-stamps">
        ${STAMPS.map((s, i) => {
          const on = earned[s.id]
          return `<li class="pp-stamp ${on ? 'earned' : 'locked'}" aria-label="${esc(s.name)}: ${on ? 'earned' : `locked. ${esc(s.how)}`}">
            ${sealHtml(s, i)}
            <b>${esc(s.name)}</b>
            <small>${on ? `Earned ${SHORT.format(keyToDate(on))}` : esc(s.how)}</small>
          </li>`
        }).join('')}
      </ul>
    </section>`
  const close = () => {
    overlay.hidden = true
    overlay.innerHTML = ''
    document.removeEventListener('keydown', onKey)
  }
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
  document.addEventListener('keydown', onKey)
  overlay.querySelector('.close')!.addEventListener('click', close)
  overlay.querySelector<HTMLButtonElement>('.close')!.focus()
}

/** Slam a "New stamp" toast in under the HUD for each stamp; each fades after a few seconds. */
export function showStampToasts(host: HTMLElement, stamps: Stamp[]) {
  if (!stamps.length) return
  let box = host.querySelector<HTMLElement>('.stamp-toasts')
  if (!box) {
    box = document.createElement('div')
    box.className = 'stamp-toasts'
    box.setAttribute('aria-live', 'polite')
    host.appendChild(box)
  }
  sfx.stampEarned()
  stamps.forEach((s, i) => {
    const el = document.createElement('div')
    el.className = 'px-panel stamp-toast'
    el.innerHTML = `${sealHtml(s, i)}<span><span class="st-k">New stamp</span><span class="st-v">${esc(s.name)}</span><span class="st-h">${esc(s.how)}</span></span>`
    box!.appendChild(el)
    window.setTimeout(() => el.classList.add('leaving'), 3000)
    window.setTimeout(() => el.remove(), 3400)
  })
}
