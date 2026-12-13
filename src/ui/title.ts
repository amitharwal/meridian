// The title screen (homepage): pixel-art scenery, the big title, today's
// expedition (the daily), your atlas progress, and routes into free play.
import type { Nav } from '../app/nav'
import { GAME_NAME } from '../brand'
import { getDaily, getDiscovered, getStats } from '../app/storage'
import { ATLAS_TOTAL } from '../engine/atlas'
import { BORDER_RUN_SECONDS } from '../engine/borderRun'
import { isPlayable } from '../engine/templates'
import { dailyNumber, dailyQuestions, dateKey, msUntilNextDaily } from '../engine/daily'
import { DAILY_ROUNDS, ROUND_SECONDS } from '../engine/scoring'
import { shareText } from '../engine/share'
import { BORDER_RUN_INFO, CATEGORY_INFO, TILE_ORDER, iconSvg } from './categories'
import { fmtCountdown, fmtInt } from './dom'
import { checkStamps } from '../app/stamps'
import { openArchive } from './archive'
import { openPassport } from './passport'
import { openModePicker, type GameMode } from './modePicker'
import { openSaveDialog } from './saveDialog'
import { shareOrCopy } from './share'
import { applySky } from './scene'
import { settingsButtonHtml, wireSettingsButtons } from './settings'
import { sfx, soundToggleHtml, wireSoundToggles } from './sound'
import type { Shell } from './shell'

const SQUARE = { PERFECT: 'perfect', GREAT: 'great', GOOD: 'good', MISS: 'miss' } as const

export function mountTitle(shell: Shell, nav: Nav): () => void {
  const key = dateKey()
  const num = dailyNumber(key)
  const played = getDaily(key)
  const stats = getStats(key)
  const daily = dailyQuestions(key)
  const found = Object.keys(getDiscovered()).length
  // Stamps earned from progress made before the passport existed (or in an archive game) land quietly.
  checkStamps()

  shell.setMode('title')
  shell.frameMapAround({})
  shell.cards.innerHTML = ''

  const stops = daily.map((q) => CATEGORY_INFO[q.category])
  const cta = played
    ? `<div class="cta-done">
         <div class="cta cta-complete" role="status">✓ Expedition #${num} complete · ${fmtInt(played.score)} pts</div>
         <div class="done-row">
           ${played.rounds ? `<div class="grade-row">${played.rounds.map((r) => `<span class="sq sq-${SQUARE[r.grade]}" title="${CATEGORY_INFO[r.category].name}: ${r.grade}">${iconSvg(CATEGORY_INFO[r.category].icon, 14)}</span>`).join('')}</div>` : ''}
           <button class="px-chip share-daily">Share result ↗</button>
           <span class="next-in">Next in <span class="countdown"></span></span>
         </div>
         <p class="share-status" aria-live="polite"></p>
       </div>`
    : `<button class="cta play-daily"><span aria-hidden="true">▶</span> Set off <span aria-hidden="true">◀</span></button>`

  shell.screen.innerHTML = `
    <div class="title-screen">
      <div class="title-top">
        <button class="px-icon open-atlas" aria-label="Open your atlas" title="Your atlas">${iconSvg(CATEGORY_INFO.places.icon, 20)}</button>
        <div class="title-top-right">
          ${settingsButtonHtml()}
          ${soundToggleHtml()}
          <span class="px-badge" title="Countries discovered">◆ ${found}/${ATLAS_TOTAL}</span>
        </div>
      </div>

      <header class="title-block">
        <h1 class="logo-big">${GAME_NAME.toUpperCase()}</h1>
        <p class="subtitle">The daily expedition</p>
        <p class="tagline">${DAILY_ROUNDS} stops · ${ROUND_SECONDS} seconds each · closer guesses score higher</p>
      </header>

      <div class="ground-ui">
        <details class="how">
          <summary>How to play</summary>
          <ul>
            <li>Every day there's a new expedition: ${DAILY_ROUNDS} questions from ${DAILY_ROUNDS} categories — places, capitals, flags, numbers, history.</li>
            <li>Drop pins, type answers, pick flags or guess numbers. Closer and faster scores more.</li>
            <li>Answer well and the countries involved are added to <b>your atlas</b>. Discover all ${ATLAS_TOTAL}.</li>
          </ul>
        </details>

        <div class="title-main">
          ${cta}
          <button class="feature-card open-atlas">
            <span class="feature-tag">Your atlas</span>
            <span class="feature-icon">${iconSvg(CATEGORY_INFO.places.icon, 22)}</span>
            <span class="feature-body">
              <span class="feature-title">${found} of ${ATLAS_TOTAL} countries</span>
              <span class="feature-bar"><span style="width:${(found / ATLAS_TOTAL) * 100}%"></span></span>
            </span>
            <span class="feature-go">View ▸</span>
          </button>
        </div>

        <div class="stops-row" aria-label="Today's stops">
          ${stops.map((s, i) => `<span class="stop" title="${s.name}"><span class="stop-n">${i + 1}</span>${iconSvg(s.icon, 14)}<span>${s.name}</span></span>`).join('<span class="stop-dash">—</span>')}
        </div>

        <section class="free-play" aria-labelledby="free-play-h">
          <div class="free-play-head"><h2 id="free-play-h">Free play</h2><span class="fp-rule" aria-hidden="true"></span><span class="fp-hint">Pick a mode, then a difficulty</span></div>
          <div class="mode-shelf">
            <button class="mode-btn mode-border" data-mode="border-run" title="${BORDER_RUN_INFO.sub}">
              <span class="mode-btn-icon" style="background:${BORDER_RUN_INFO.color}">${iconSvg(BORDER_RUN_INFO.icon, 28)}</span>
              <span class="mode-btn-text"><span class="mode-btn-name">${BORDER_RUN_INFO.name}</span><span class="mode-btn-sub">${BORDER_RUN_SECONDS} s · hop borders</span></span>
            </button>
            ${TILE_ORDER.map((tile) => {
              const info = CATEGORY_INFO[tile]
              const ok = tile === 'mixed' || isPlayable(tile)
              return `<button class="mode-btn" data-mode="${tile}" title="${ok ? info.sub : 'Coming soon'}"${ok ? '' : ' disabled'}>
                <span class="mode-btn-icon" style="background:${info.color}">${iconSvg(info.icon, 22)}</span>
                <span class="mode-btn-name">${info.name}</span>
              </button>`
            }).join('')}
          </div>
        </section>

        <div class="foot-row">
          <span class="foot-meta">Expedition #${num} · Streak ${stats.streak}</span>
          <div class="foot-chips">
            <button class="px-chip open-passport">Passport ✦</button>
            <button class="px-chip open-archive">Archive ▤</button>
            <button class="px-chip open-save">Save ⇅</button>
          </div>
        </div>
      </div>
    </div>`

  const $ = <T extends HTMLElement>(sel: string) => shell.screen.querySelector<T>(sel)
  const countdown = $('.countdown')
  const tick = () => {
    if (countdown) countdown.textContent = fmtCountdown(msUntilNextDaily())
    applySky() // the sky follows the clock (dawn → day → dusk → night)
    if (dateKey() !== key) nav.home() // a new day began while the title screen was open
  }
  tick()
  const timer = window.setInterval(tick, 1000)

  // Raise the horizon to fit the controls, so they always sit on the dark earth (scene.css --horizon).
  const ground = $('.ground-ui')!
  const fitHorizon = () => shell.root.style.setProperty('--ground-ui-h', `${Math.ceil(ground.getBoundingClientRect().height) + 28}px`)
  const groundRo = new ResizeObserver(fitHorizon)
  groundRo.observe(ground)

  wireSoundToggles(shell.screen)
  wireSettingsButtons(shell.screen, shell.overlay)
  $('.open-passport')!.addEventListener('click', () => openPassport(shell))
  $('.play-daily')?.addEventListener('click', () => {
    sfx.start()
    nav.play({ mode: 'daily', key, number: num, questions: daily })
  })
  shell.screen.querySelectorAll('.open-atlas').forEach((b) => b.addEventListener('click', () => nav.atlas()))
  shell.screen.querySelectorAll<HTMLButtonElement>('.mode-btn:not(:disabled)').forEach((b) =>
    b.addEventListener('click', () => openModePicker(shell, nav, b.dataset.mode as GameMode)),
  )
  $('.open-save')!.addEventListener('click', () => openSaveDialog(shell, nav))
  $('.open-archive')!.addEventListener('click', () => openArchive(shell, nav))
  $('.share-daily')?.addEventListener('click', async () => {
    if (!played?.rounds) return
    const url = `${location.host}${import.meta.env.BASE_URL}`.replace(/\/$/, '')
    const result = await shareOrCopy(shareText(`${GAME_NAME} #${num} · ${fmtInt(played.score)} pts`, played.rounds, url))
    $('.share-status')!.textContent = result === 'copied' ? 'Copied! Paste it anywhere.' : result === 'failed' ? 'Couldn’t copy — try again.' : ''
  })

  return () => {
    window.clearInterval(timer)
    groundRo.disconnect()
    shell.root.style.removeProperty('--ground-ui-h')
    shell.overlay.hidden = true
    shell.overlay.innerHTML = ''
  }
}
