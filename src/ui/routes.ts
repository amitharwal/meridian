// "Routes": the free-play picker — difficulty plus one tile per category.
import type { Nav } from '../app/nav'
import { getBorderBest, getDifficulty, setDifficulty } from '../app/storage'
import { BORDER_RUN_SECONDS, HOP_SECONDS } from '../engine/borderRun'
import { MAX_LIVES } from '../engine/scoring'
import { isPlayable, poolSize } from '../engine/templates'
import { HISTORY_IS_DRAFT_ONLY } from '../engine/templates/history'
import { DIFFICULTIES, type CategoryChoice, type Difficulty } from '../engine/types'
import { CATEGORY_INFO, TILE_ORDER, iconSvg } from './categories'
import { fmtInt } from './dom'
import { newFreeGame } from './game/GameScreen'
import type { Shell } from './shell'

function questionCount(tile: CategoryChoice): string {
  if (tile === 'mixed') return 'Everything'
  if (tile === 'history' && HISTORY_IS_DRAFT_ONLY) return 'In review'
  const n = DIFFICULTIES.reduce((sum, d) => sum + poolSize(tile, d), 0)
  if (!n) return 'Soon'
  return `${fmtInt(n >= 1000 ? Math.floor(n / 100) * 100 : Math.floor(n / 10) * 10)}+ Qs`
}

export function openRoutes(shell: Shell, nav: Nav) {
  let difficulty: Difficulty = getDifficulty()
  const overlay = shell.overlay
  overlay.hidden = false
  overlay.innerHTML = `
    <section class="px-panel routes-panel rise" role="dialog" aria-label="Choose a route">
      <header class="panel-head">
        <h2>Choose a route</h2>
        <button class="px-icon close" aria-label="Close">✕</button>
      </header>
      <div class="px-seg" role="group" aria-label="Difficulty">
        ${DIFFICULTIES.map((d) => `<button data-diff="${d}" aria-pressed="${d === difficulty}">${d}</button>`).join('')}
      </div>
      <button class="br-tile">
        <span class="br-tag">New mode</span>
        <span class="br-icon"><svg viewBox="0 0 8 8" width="30" height="30" shape-rendering="crispEdges" aria-hidden="true"><path d="M0 1h3v1h1v2H3v1H0zM5 3h3v4H4V6h1zM3 3h2v1H3z"/></svg></span>
        <span class="br-text"><b>Border Run</b><small>Name neighbouring countries against a ${BORDER_RUN_SECONDS} s clock. Every hop adds +${HOP_SECONDS} s.</small></span>
        <span class="br-go"><span class="br-best-line"></span>Go ▸</span>
      </button>
      <p class="panel-sub">Categories: endless rounds · ${MAX_LIVES} lives · every country is fair game</p>
      <div class="route-grid">
        ${TILE_ORDER.map((tile) => {
          const info = CATEGORY_INFO[tile]
          const ok = tile === 'mixed' || isPlayable(tile)
          return `
            <button class="route-tile" data-tile="${tile}"${ok ? '' : ' disabled'}>
              <span class="route-icon" style="background:${info.color}">${iconSvg(info.icon, 22)}</span>
              <span class="route-name">${info.name}</span>
              <span class="route-sub">${ok ? info.sub : 'Coming soon'}</span>
              <span class="route-count">${questionCount(tile)}</span>
            </button>`
        }).join('')}
      </div>
    </section>`

  const close = () => {
    overlay.hidden = true
    overlay.innerHTML = ''
    document.removeEventListener('keydown', onKey)
  }
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
  document.addEventListener('keydown', onKey)
  overlay.querySelector('.close')!.addEventListener('click', close)
  overlay.addEventListener('click', (e) => e.target === overlay && close(), { once: true })

  const diffButtons = overlay.querySelectorAll<HTMLButtonElement>('[data-diff]')
  diffButtons.forEach((btn) =>
    btn.addEventListener('click', () => {
      difficulty = btn.dataset.diff as Difficulty
      setDifficulty(difficulty)
      diffButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
      showBest()
    }),
  )
  overlay.querySelectorAll<HTMLButtonElement>('.route-tile:not(:disabled)').forEach((btn) =>
    btn.addEventListener('click', () => {
      close()
      nav.play(newFreeGame(btn.dataset.tile as CategoryChoice, difficulty))
    }),
  )
  const showBest = () => {
    const best = getBorderBest(difficulty)
    overlay.querySelector('.br-best-line')!.innerHTML = best ? `Best: ${fmtInt(best.score)} · ${best.countries} ${best.countries === 1 ? 'country' : 'countries'}<br>` : ''
  }
  showBest()
  overlay.querySelector('.br-tile')!.addEventListener('click', () => {
    close()
    nav.borderRun(difficulty)
  })
  overlay.querySelector<HTMLButtonElement>(`[data-diff="${difficulty}"]`)?.focus()
}
