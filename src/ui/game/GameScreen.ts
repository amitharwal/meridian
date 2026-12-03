// A game in progress. It runs inside the shell on the shared world map: a HUD bar
// across the top (progress, question, timer, score) and an answer dock at the bottom. Each question type's controls and
// overlays come from its RoundView (./rounds). Good answers discover countries,
// which colour in on the map right away.
import type { Nav } from '../../app/nav'
import { addRecent, discover, discoveredNumerics, getRecent, recordDaily } from '../../app/storage'
import { discoveriesFrom } from '../../engine/atlas'
import { countryByIso3 } from '../../engine/countries'
import { dateKey } from '../../engine/daily'
import { createDeck } from '../../engine/deck'
import { evaluate } from '../../engine/evaluate'
import { MAX_LIVES, ROUND_SECONDS } from '../../engine/scoring'
import type { CategoryChoice, Difficulty, Outcome, Question, Response } from '../../engine/types'
import { LINE_DRAW_MS } from '../../map/WorldMap'
import { CATEGORY_INFO } from '../categories'
import { countUp, esc, fmtInt, fmtKm, heartSvg, replayClass } from '../dom'
import type { Shell } from '../shell'
import { sfx, soundToggleHtml, wireSoundToggles } from '../sound'
import { showPostcard, type PlayedRound } from './postcard'
import { viewFor, type RoundContext, type RoundHandle } from './rounds'

export type GameConfig =
  | {
      mode: 'daily'
      key: string
      number: number
      questions: Question[]
      /** Played from the archive, after its day: recorded, but doesn't count toward streaks. */
      archive?: boolean
      /** A replay of a daily already played: nothing is recorded. */
      practice?: boolean
    }
  | { mode: 'free'; category: CategoryChoice; difficulty: Difficulty; next: () => Question }

/** A free-play game whose deck avoids questions the player saw recently (even in earlier sessions). */
export function newFreeGame(category: CategoryChoice, difficulty: Difficulty): GameConfig {
  return { mode: 'free', category, difficulty, next: createDeck({ category, difficulty, recent: getRecent(), onDraw: addRecent }) }
}

const FINE_POINTER = window.matchMedia('(pointer: fine)').matches
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function mountGame(shell: Shell, config: GameConfig, nav: Nav): () => void {
  const { map, stage, veil, overlay } = shell
  shell.setMode('game')
  shell.cards.innerHTML = ''
  map.setDiscovered(discoveredNumerics())

  shell.screen.innerHTML = `
    <div class="game-screen">
      <header class="px-panel hud">
        <div class="hud-left">
          <button class="px-chip leave" aria-label="Leave and return to the title screen">◀ Quit</button>
          <span class="mode-label"></span>
          <span class="round-label"></span>
          <div class="progress"></div>
        </div>
        <section class="hud-q" aria-live="polite">
          <span class="prompt"></span>
          <h1 class="qname"></h1>
          <p class="qhint" hidden></p>
        </section>
        <div class="hud-right">
          <div class="hud-score-row">${soundToggleHtml()}<div class="hud-score"><span>Score</span><strong class="score">0</strong></div></div>
          <span class="kind"></span>
        </div>
        <div class="timer-wrap">
          <div class="timer" role="timer" aria-label="Time left">${'<span></span>'.repeat(ROUND_SECONDS)}</div>
          <span class="secs"></span>
        </div>
      </header>
      <footer class="px-panel dock"><div class="dock-center"></div></footer>
    </div>`

  const gameRoot = shell.screen.querySelector<HTMLElement>('.game-screen')!
  const $ = <T extends HTMLElement>(sel: string, root: ParentNode = gameRoot) => root.querySelector<T>(sel)!
  shell.frameMapAround({ top: $('.hud'), bottom: $('.dock') })
  const timerEl = $('.timer')
  const secsEl = $('.secs')
  const segs = Array.from(timerEl.children) as HTMLElement[]
  const hudQ = $('.hud-q')
  const progressEl = $('.progress')
  const scoreEl = $('.score')
  const scoreBox = $('.hud-score')
  const dock = $('.dock-center')

  const played: PlayedRound[] = []
  const newlyFound: string[] = []
  const isDaily = config.mode === 'daily'
  let q: Question
  let round = 0
  let score = 0
  let lives = MAX_LIVES
  let phase: 'answering' | 'reveal' | 'over' = 'answering'
  let handle: RoundHandle | void
  let raf = 0
  let roundStart = 0
  let secondsLeft = ROUND_SECONDS
  let shownSegs = -1
  /** Pending reveal animations, cancelled when the round or screen changes. */
  let timers: number[] = []
  const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms))
  const clearTimers = () => {
    timers.forEach(clearTimeout)
    timers = []
  }

  const ctx: RoundContext = {
    root: shell.root,
    map,
    veil,
    stage,
    dock,
    finePointer: FINE_POINTER,
    submit: (response) => finishRound(response),
  }

  $('.mode-label').textContent =
    config.mode === 'daily'
      ? `Daily #${config.number}${config.practice ? ' · practice' : config.archive ? ' · archive' : ''}`
      : `${CATEGORY_INFO[config.category].name} · ${config.difficulty}`

  // ---------- HUD ----------

  function renderProgress(lostLife = false) {
    if (config.mode === 'daily') {
      progressEl.className = 'progress pips'
      progressEl.setAttribute('aria-label', `Stop ${round} of ${config.questions.length}`)
      progressEl.innerHTML = config.questions
        .map((_, i) => `<span class="${i < round - 1 ? 'done' : i === round - 1 ? 'current' : ''}"></span>`)
        .join('')
    } else {
      progressEl.className = 'progress lives'
      progressEl.setAttribute('aria-label', `${lives} of ${MAX_LIVES} lives left`)
      progressEl.innerHTML = Array.from({ length: MAX_LIVES }, (_, i) => heartSvg(i < lives)).join('')
      if (lostLife) progressEl.children[lives]?.classList.add('heart-break')
    }
  }

  function renderHeading() {
    $('.round-label').textContent = config.mode === 'daily' ? `Stop ${round} of ${config.questions.length}` : `Round ${round}`
    $('.prompt').textContent = q.prompt
    const title = $('.qname')
    title.textContent = q.title
    title.classList.toggle('long', q.title.length > 22)
    const hint = $('.qhint')
    const hintText = q.type === 'pin' ? q.hint : undefined
    hint.textContent = hintText ?? ''
    hint.hidden = !hintText
    $('.kind').textContent = `${CATEGORY_INFO[q.category].name} · ${viewFor(q).verb}`
    shell.root.dataset.type = q.type
    replayClass(hudQ, 'slam')
  }

  function renderTimer() {
    const filled = Math.ceil(secondsLeft)
    if (filled === shownSegs) return
    shownSegs = filled
    segs.forEach((s, i) => s.classList.toggle('on', i < filled))
    timerEl.classList.toggle('urgent', filled <= 5 && phase === 'answering')
    timerEl.setAttribute('aria-label', `${filled} seconds left`)
    secsEl.textContent = `${filled}s`
    if (phase === 'answering' && filled > 0 && filled <= 5) sfx.tick(filled === 1)
  }

  function tick() {
    secondsLeft = Math.max(0, ROUND_SECONDS - (performance.now() - roundStart) / 1000)
    renderTimer()
    if (secondsLeft <= 0) return finishRound(null)
    raf = requestAnimationFrame(tick)
  }

  // ---------- Rounds ----------

  function startRound() {
    clearTimers()
    document.querySelectorAll('.fly-pts').forEach((el) => el.remove())
    scoreEl.textContent = fmtInt(score)
    q = config.mode === 'daily' ? config.questions[round] : config.next()
    round++
    phase = 'answering'

    renderProgress()
    renderHeading()
    map.reset()
    map.pickEnabled = false
    map.onPick = undefined
    veil.hidden = true
    veil.classList.remove('light')
    stage.innerHTML = ''
    dock.innerHTML = ''
    handle = viewFor(q).mount(q, ctx)
    sfx.question()

    secondsLeft = ROUND_SECONDS
    shownSegs = -1
    roundStart = performance.now()
    raf = requestAnimationFrame(tick)
  }

  function finishRound(response: Response) {
    if (phase !== 'answering') return
    cancelAnimationFrame(raf)
    phase = 'reveal'
    handle = undefined
    map.pickEnabled = false
    timerEl.classList.remove('urgent')
    shell.root.querySelectorAll<HTMLInputElement | HTMLButtonElement>('.dock-center input, .dock-center button, .board-stage button').forEach((el) => (el.disabled = true))

    const outcome = evaluate(q, response, secondsLeft)
    if (outcome.timedOut) sfx.timeUp()
    else sfx.lock()
    const view = viewFor(q)
    view.reveal(q, response, outcome, ctx)

    // The atlas: a good answer discovers the countries the question was about.
    const fresh = discover(discoveriesFrom(q, outcome), dateKey())
    if (fresh.length) {
      newlyFound.push(...fresh)
      const numerics = fresh.map((c) => countryByIso3(c)?.numeric).filter((n): n is string => !!n)
      later(reducedMotion() ? 0 : 500, () => {
        map.setDiscovered(discoveredNumerics())
        map.flash(numerics)
      })
      later(reducedMotion() ? 0 : 1300, () => sfx.discover())
    }

    const lostLife = !isDaily && outcome.costsLife
    played.push({ q, outcome, label: view.label(q) })
    if (lostLife) {
      lives--
      renderProgress(true)
    }
    const before = score
    score += outcome.pts
    const over = config.mode === 'daily' ? round >= config.questions.length : lives <= 0
    if (over) phase = 'over'
    showResult(view.result(q, response, outcome), outcome, before, lostLife, over, fresh)
  }

  /**
   * Result card choreography: (pin rounds) the line draws first; then the
   * numbers count up, the grade stamp lands and the points fly into the score.
   */
  function showResult(
    text: { headline: string; detail: string },
    outcome: Outcome,
    before: number,
    lostLife: boolean,
    over: boolean,
    fresh: string[],
  ) {
    const reduced = reducedMotion()
    const drawsLine = q.type === 'pin' && !outcome.timedOut && (outcome.km ?? 0) > 0
    const lead = reduced ? 0 : drawsLine ? LINE_DRAW_MS : 150
    const names = fresh.map((c) => countryByIso3(c)?.name).filter(Boolean) as string[]
    // Picture/word options stay visible (marked right/wrong) above the result; forms are replaced.
    const keep = dock.querySelector('.options-row')?.outerHTML ?? ''
    dock.innerHTML = `${keep}
      <section class="result rise">
        <span class="stamp grade-${outcome.grade.toLowerCase()}" style="animation-delay:${lead + 350}ms">${outcome.grade}</span>
        <div class="result-top">
          <span class="result-headline">${text.headline}</span>
          <strong class="result-pts">+<span class="pts-count">0</span></strong>
        </div>
        <p class="result-detail">${text.detail}${lostLife ? ' <span class="chip chip-ink">−1 life</span>' : ''}</p>
        ${names.length ? `<p class="result-found">✦ Added to your atlas: <b>${esc(names.join(', '))}</b></p>` : ''}
        <button class="btn btn-primary next">${over ? 'See results →' : 'Next →'}</button>
      </section>`

    // Sounds follow the visual beats: grade jingle as the numbers count, thud as the stamp lands.
    if (!outcome.timedOut) later(lead, () => ({ PERFECT: sfx.perfect, GREAT: sfx.great, GOOD: sfx.good, MISS: sfx.miss })[outcome.grade]())
    later(lead + 350 + 120, () => sfx.stamp())
    if (lostLife) later(lead + 600, () => sfx.hurt())

    const kmEl = dock.querySelector<HTMLElement>('.km-count')
    const ptsEl = $('.pts-count', dock)
    if (reduced) {
      if (kmEl) kmEl.textContent = fmtKm(outcome.km ?? 0)
      ptsEl.textContent = fmtInt(outcome.pts)
      scoreEl.textContent = fmtInt(before + outcome.pts)
    } else {
      if (kmEl) {
        const km = outcome.km ?? 0
        kmEl.textContent = fmtKm(0)
        later(lead, () => countUp(kmEl, 0, km, 600, fmtKm))
      }
      later(lead, () => countUp(ptsEl, 0, outcome.pts, 600))
      if (outcome.pts > 0) later(lead + 700, () => flyPoints(ptsEl, outcome.pts, before))
    }

    const next = $<HTMLButtonElement>('.next', dock)
    next.addEventListener('click', () => (over ? endGame() : startRound()))
    next.focus({ preventScroll: true })
    dock.querySelector('.result')!.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
  }

  /** "+842" lifts off the result card and lands in the score box, which then counts up. */
  function flyPoints(from: HTMLElement, pts: number, before: number) {
    const a = from.getBoundingClientRect()
    const b = scoreEl.getBoundingClientRect()
    const fly = document.createElement('span')
    fly.className = 'fly-pts'
    fly.textContent = `+${fmtInt(pts)}`
    fly.style.left = `${a.left}px`
    fly.style.top = `${a.top}px`
    document.body.appendChild(fly)
    requestAnimationFrame(() => {
      fly.style.transform = `translate(${b.right - a.right}px, ${b.top - a.top}px) scale(0.8)`
      fly.style.opacity = '0.2'
    })
    // Removal must not depend on `later` (cleared if the player moves on quickly).
    window.setTimeout(() => fly.remove(), 700)
    later(650, () => {
      sfx.coin()
      countUp(scoreEl, before, before + pts, 500)
      replayClass(scoreBox, 'bump')
    })
  }

  function endGame() {
    clearTimers()
    if (config.mode === 'daily' && !config.practice) {
      recordDaily(config.key, {
        score,
        rounds: played.map(({ q, outcome }) => ({ category: q.category, grade: outcome.grade })),
        ...(config.archive ? { late: true } : {}),
      })
    }
    sfx.results()
    showPostcard(overlay, { config, score, played, newlyFound, nav })
  }

  // ---------- Keyboard ----------

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && phase !== 'over') return nav.home()
    if (e.repeat || phase !== 'answering' || !handle?.onKey) return
    const target = e.target as HTMLElement
    if (target.closest('input, textarea, button')) return
    if (handle.onKey(e)) e.preventDefault()
  }

  $('.leave').addEventListener('click', () => nav.home())
  wireSoundToggles(gameRoot)
  document.addEventListener('keydown', onKey)

  startRound()

  return () => {
    clearTimers()
    document.querySelectorAll('.fly-pts').forEach((el) => el.remove())
    cancelAnimationFrame(raf)
    document.removeEventListener('keydown', onKey)
    map.pickEnabled = false
    map.onPick = undefined
    veil.hidden = true
    stage.innerHTML = ''
    overlay.hidden = true
    overlay.innerHTML = ''
    delete shell.root.dataset.type
  }
}
