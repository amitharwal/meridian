// End-of-game results: score, earned title, one stamp per round, new atlas countries, and SHARE.
import type { Nav } from '../../app/nav'
import { GAME_NAME } from '../../brand'
import { msUntilNextDaily } from '../../engine/daily'
import { titleFor } from '../../engine/scoring'
import { countryByIso3 } from '../../engine/countries'
import { CATEGORY_EMOJI, shareText } from '../../engine/share'
import type { Outcome, Question } from '../../engine/types'
import type { Stamp } from '../../engine/achievements'
import { CATEGORY_INFO, iconSvg } from '../categories'
import { sealHtml } from '../passport'
import { esc, fmtCountdown, fmtInt } from '../dom'
import { shareOrCopy } from '../share'
import { newFreeGame, type GameConfig } from './GameScreen'

export interface PlayedRound {
  q: Question
  outcome: Outcome
  /** Short description, e.g. "Kenya → Nairobi". */
  label: string
}

export function showPostcard(
  overlay: HTMLElement,
  { config, score, played, newlyFound, newStamps = [], nav }: { config: GameConfig; score: number; played: PlayedRound[]; newlyFound: string[]; newStamps?: Stamp[]; nav: Nav },
) {
  const found = newlyFound.map((c) => countryByIso3(c)?.name).filter(Boolean) as string[]
  const heading = config.mode === 'daily' ? `Daily #${config.number}${config.practice ? ' · practice' : config.archive ? ' · archive' : ''}` : `${CATEGORY_INFO[config.category].name} · ${config.difficulty}`
  const stamps = played
    .map(({ q, outcome, label }) => {
      const info = CATEGORY_INFO[q.category]
      return `
      <li class="pc-stamp grade-${outcome.grade.toLowerCase()}" title="${esc(label)}">
        <span class="pc-icon" style="background:${info.color}">${iconSvg(info.icon, 14)}</span>
        <span class="pc-grade">${outcome.grade}</span>
        <span class="pc-name">${esc(label)}</span>
        <span class="pc-how">${outcome.summary.toLowerCase()} · ${fmtInt(outcome.pts)} pts</span>
      </li>`
    })
    .join('')

  overlay.hidden = false
  overlay.innerHTML = `
    <section class="px-panel postcard rise" role="dialog" aria-label="Results">
      <header class="postcard-top">
        <div>
          <span class="eyebrow">${config.mode === 'daily' ? 'Expedition complete' : 'Run over'}</span>
          <h2>${heading}</h2>
        </div>
        <span class="postage" aria-hidden="true">${iconSvg(CATEGORY_INFO[config.mode === 'daily' ? 'places' : config.category].icon, 26)}</span>
      </header>
      <div class="postcard-score"><strong>${fmtInt(score)}</strong><span>pts${config.mode === 'free' ? ` · ${played.length} rounds` : ''}</span></div>
      <div class="postcard-title">★ ${titleFor(score, played.length)} ★</div>
      <ol class="postcard-stamps">${stamps}</ol>
      <p class="postcard-found">${
        found.length
          ? `◆ <b>${found.length} new ${found.length === 1 ? 'country' : 'countries'}</b> in your atlas: ${esc(found.join(', '))}`
          : 'No new countries this time — keep exploring.'
      }</p>
      ${newStamps.length ? `<p class="postcard-newstamps">${newStamps.map((st, i) => sealHtml(st, i)).join('')}<span>✦ New ${newStamps.length === 1 ? 'stamp' : 'stamps'}: <b>${esc(newStamps.map((st) => st.name).join(', '))}</b></span></p>` : ''}
      <div class="end-actions">
        <button class="px-btn-big share">Share ↗</button>
        ${config.mode === 'free' ? '<button class="px-btn-big alt again">Play again</button>' : ''}
        ${found.length ? '<button class="px-btn-big alt view-atlas">View atlas</button>' : ''}
        <button class="px-btn-big alt go-home">Home</button>
      </div>
      <p class="share-status" aria-live="polite">${config.mode === 'daily' ? `Next daily in ${fmtCountdown(msUntilNextDaily())}` : ''}</p>
      <pre class="share-fallback" hidden></pre>
    </section>`

  const url = `${location.host}${import.meta.env.BASE_URL}`.replace(/\/$/, '')
  const text = shareText(
    config.mode === 'daily'
      ? `${GAME_NAME} #${config.number}${config.practice ? ' (practice)' : config.archive ? ' (archive)' : ''} · ${fmtInt(score)} pts`
      : `${GAME_NAME} ${CATEGORY_EMOJI[config.category]} ${CATEGORY_INFO[config.category].name} (${config.difficulty}) · ${fmtInt(score)} pts`,
    played.map(({ q, outcome }) => ({ category: q.category, grade: outcome.grade })),
    url,
  )
  const $ = <T extends HTMLElement>(sel: string) => overlay.querySelector<T>(sel)!
  const status = $('.share-status')
  $('.share').addEventListener('click', async () => {
    const result = await shareOrCopy(text)
    if (result === 'copied') status.textContent = 'Copied! Paste it anywhere.'
    else if (result === 'failed') {
      status.textContent = 'Copy this:'
      const pre = $('.share-fallback')
      pre.textContent = text
      pre.hidden = false
    }
  })
  $('.go-home').addEventListener('click', () => nav.home())
  overlay.querySelector('.view-atlas')?.addEventListener('click', () => nav.atlas())
  if (config.mode === 'free') {
    const { category, difficulty } = config
    $('.again').addEventListener('click', () => nav.play(newFreeGame(category, difficulty)))
  }
  $<HTMLButtonElement>('.share').focus({ preventScroll: true })
}
