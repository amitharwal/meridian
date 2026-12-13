// Free play, step two: the player picked a game mode on the title screen (a category or
// Border Run); this dialog picks the difficulty and starts it. The last difficulty is remembered.
import type { Nav } from '../app/nav'
import { getBorderBest, getDifficulty, setDifficulty } from '../app/storage'
import { BORDER_RUN_SECONDS, HOP_SECONDS } from '../engine/borderRun'
import { COUNTRIES } from '../engine/countries'
import { MAX_LIVES } from '../engine/scoring'
import { poolSize } from '../engine/templates'
import { DIFFICULTIES, type CategoryChoice, type Difficulty } from '../engine/types'
import { BORDER_RUN_INFO, CATEGORY_INFO, iconSvg } from './categories'
import { esc, fmtInt } from './dom'
import { newFreeGame } from './game/GameScreen'
import type { Shell } from './shell'

/** A free-play mode: a question category (or the mixed bag), or Border Run. */
export type GameMode = CategoryChoice | 'border-run'

const DIFF_NAME: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }
const TIER_WORD: Record<Difficulty, string> = { easy: 'well-known', medium: 'in-between', hard: 'lesser-known' }
const BORDER_START: Record<Difficulty, string> = {
  easy: 'Start in a well-known country',
  medium: 'Start somewhere trickier',
  hard: 'Start somewhere obscure',
}

/** What each difficulty means for this mode, plus the best score where one is kept. */
function difficultyLines(mode: GameMode, d: Difficulty): { sub: string; best: string } {
  if (mode === 'border-run') {
    const best = getBorderBest(d)
    return { sub: BORDER_START[d], best: best ? `Best ${fmtInt(best.score)} · ${best.countries} countries` : '' }
  }
  if (mode === 'history') return { sub: `${fmtInt(poolSize('history', d))} questions`, best: '' }
  const n = COUNTRIES.filter((c) => c.tier === d).length
  return { sub: `${n} ${TIER_WORD[d]} countries`, best: '' }
}

export function openModePicker(shell: Shell, nav: Nav, mode: GameMode) {
  let difficulty: Difficulty = getDifficulty()
  const info = mode === 'border-run' ? BORDER_RUN_INFO : CATEGORY_INFO[mode]
  const rules =
    mode === 'border-run'
      ? `${BORDER_RUN_SECONDS} s clock · +${HOP_SECONDS} s per hop · islands are reachable by sea`
      : `Endless rounds · ${MAX_LIVES} lives`
  const overlay = shell.overlay
  overlay.hidden = false
  overlay.innerHTML = `
    <section class="px-panel mode-panel rise" role="dialog" aria-labelledby="mode-title">
      <header class="mode-head">
        <span class="mode-icon" style="background:${info.color}">${iconSvg(info.icon, 30)}</span>
        <span class="mode-titles"><h2 id="mode-title">${esc(info.name)}</h2><span>${esc(info.sub)}</span></span>
        <button class="px-icon close" aria-label="Close">✕</button>
      </header>
      <p class="mode-k" id="mode-diff-label">Choose a difficulty</p>
      <div class="mode-diffs" role="group" aria-labelledby="mode-diff-label">
        ${DIFFICULTIES.map((d) => {
          const { sub, best } = difficultyLines(mode, d)
          return `<button class="mode-diff" data-diff="${d}" aria-pressed="${d === difficulty}">
            <span class="md-name">${DIFF_NAME[d]}</span><span class="md-sub">${esc(sub)}</span>${best ? `<span class="md-best">${esc(best)}</span>` : ''}
          </button>`
        }).join('')}
      </div>
      <button class="cta mode-play"><span aria-hidden="true">▶</span> Play <span class="mode-play-d">${DIFF_NAME[difficulty]}</span></button>
      <p class="mode-rules">${esc(rules)} · Esc to go back</p>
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

  const play = overlay.querySelector<HTMLButtonElement>('.mode-play')!
  const diffButtons = overlay.querySelectorAll<HTMLButtonElement>('[data-diff]')
  diffButtons.forEach((btn) =>
    btn.addEventListener('click', () => {
      difficulty = btn.dataset.diff as Difficulty
      setDifficulty(difficulty)
      diffButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
      play.querySelector('.mode-play-d')!.textContent = DIFF_NAME[difficulty]
    }),
  )
  play.addEventListener('click', () => {
    close()
    if (mode === 'border-run') nav.borderRun(difficulty)
    else nav.play(newFreeGame(mode, difficulty))
  })
  play.focus({ preventScroll: true })
}
