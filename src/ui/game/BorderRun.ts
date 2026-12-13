// Border Run screen: name countries that share a land border, against a 90 s clock that
// every hop extends. Rules live in engine/borderRun.ts; this is the HUD, the answer dock,
// the map (current country gold, earlier stops coloured in, a numbered trail) and the postcard.
import { reducedMotion } from '../../app/motion'
import type { Nav } from '../../app/nav'
import { checkStamps } from '../../app/stamps'
import { bumpCounters, discover, getBorderBest, recordBorderRun } from '../../app/storage'
import { GAME_NAME } from '../../brand'
import type { Stamp } from '../../engine/achievements'
import {
  BORDER_RUN_SECONDS,
  advance,
  isSeaLink,
  neighborsOf,
  borderRunShare,
  createRun,
  judge,
  networkComplete,
  runTitle,
  unusedNeighbors,
  type Run,
} from '../../engine/borderRun'
import { countryByIso3 } from '../../engine/countries'
import { dateKey } from '../../engine/daily'
import { distanceKm, labelPoint } from '../../engine/geo'
import type { Difficulty } from '../../engine/types'
import { esc, fmtInt, replayClass } from '../dom'
import { sealHtml, showStampToasts } from '../passport'
import { settingsButtonHtml, wireSettingsButtons } from '../settings'
import { shareOrCopy } from '../share'
import type { Shell } from '../shell'
import { sfx, soundToggleHtml, wireSoundToggles } from '../sound'

/** Clock bar: one segment per 3 seconds of the starting 90. */
const SEGMENTS = 30
const COUNT_MS = 420
/** How many recent stops the dock's trail shows (fewer on phones, to keep the dock short). */
const trailChips = () => (window.matchMedia('(max-width: 760px)').matches ? 1 : 6)
/** Neighbours further than this (centre to centre) are left out of the map framing. */
const NEIGHBOURHOOD_KM = 2500

const nameOf = (iso3: string) => countryByIso3(iso3)?.name ?? iso3
const numericOf = (iso3: string) => countryByIso3(iso3)?.numeric ?? null

export function mountBorderRun(shell: Shell, difficulty: Difficulty, nav: Nav): () => void {
  const { map, overlay } = shell
  shell.setMode('game')
  shell.cards.innerHTML = ''
  shell.stage.innerHTML = ''
  shell.veil.hidden = true
  delete shell.root.dataset.type

  let run: Run = createRun(difficulty)
  const newlyFound: string[] = []
  const newStamps: Stamp[] = []
  let phase: 'intro' | 'running' | 'over' = 'intro'
  let endsAt = 0
  let raf = 0
  let shownSecs = -1
  let feedbackTimer = 0
  const timers: number[] = []
  const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms))

  shell.screen.innerHTML = `
    <div class="game-screen border-run">
      <header class="px-panel hud">
        <div class="hud-left">
          <button class="px-chip leave" aria-label="Leave and return to the title screen">◀ Quit</button>
          <span class="mode-label">Border Run · ${difficulty}</span>
          <span class="round-label br-count"></span>
        </div>
        <section class="hud-q" aria-live="polite">
          <span class="prompt">Name a country bordering</span>
          <h1 class="qname br-current"></h1>
          <p class="qhint br-left"></p>
        </section>
        <div class="hud-right">
          <div class="hud-score-row">${settingsButtonHtml()}${soundToggleHtml()}<div class="hud-score"><span>Score</span><strong class="score">0</strong></div></div>
        </div>
        <div class="timer-wrap">
          <div class="timer br-timer" role="timer" aria-label="Time left">${'<span></span>'.repeat(SEGMENTS)}</div>
          <span class="br-plus" aria-hidden="true"></span>
          <span class="secs"></span>
        </div>
      </header>
      <footer class="px-panel dock">
        <div class="dock-center">
          <form class="answer-form br-form" autocomplete="off">
            <label class="answer-field">
              <span class="label br-label"></span>
              <input name="answer" type="text" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="go" aria-label="Country name" disabled />
            </label>
            <button class="btn btn-primary br-hop" type="submit" disabled>Hop ▶</button>
          </form>
          <p class="br-feedback" aria-live="polite"></p>
          <div class="br-trail"></div>
        </div>
      </footer>
      <div class="intro" aria-live="polite"></div>
    </div>`

  const root = shell.screen.querySelector<HTMLElement>('.border-run')!
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!
  shell.frameMapAround({ top: $('.hud'), bottom: $('.dock') })
  const input = $<HTMLInputElement>('input')
  const hopBtn = $<HTMLButtonElement>('.br-hop')
  const feedback = $('.br-feedback')
  const scoreEl = $('.score')
  const timerEl = $('.br-timer')
  const segs = Array.from(timerEl.children) as HTMLElement[]
  const secsEl = $('.secs')
  const plusEl = $('.br-plus')
  const intro = $('.intro')

  // ---------- Rendering ----------

  function renderRun(focus = true) {
    const cur = run.current
    const left = unusedNeighbors(run, cur).length
    const total = neighborsOf(cur).length
    $('.br-current').textContent = nameOf(cur)
    const bySea = neighborsOf(cur).filter((n) => isSeaLink(cur, n)).length
    $('.br-left').textContent = `${total} ${total === 1 ? 'neighbour' : 'neighbours'}${bySea ? ` (${bySea} by sea)` : ''} · ${left ? `${left} not used yet` : 'all used — branch from an earlier stop'}`
    $('.br-count').textContent = `${run.stops.length} ${run.stops.length === 1 ? 'country' : 'countries'}`
    $('.br-label').innerHTML = `Neighbour of ${esc(nameOf(cur))}, by land or sea${run.stops.length > 1 ? '<span class="br-or"> (or of any earlier stop)</span>' : ''}`
    scoreEl.textContent = fmtInt(run.score)

    const shown = run.stops.slice(-trailChips())
    const offset = run.stops.length - shown.length
    $('.br-trail').innerHTML =
      (offset ? `<span class="br-more">+${offset} earlier</span>` : '') +
      shown
        .map((s, i) => `<span class="br-stop${s === cur ? ' now' : ''}"><b>${offset + i + 1}</b>${esc(nameOf(s))}</span>`)
        .join('<span class="br-arrow">→</span>') +
      `<button type="button" class="px-chip br-end">End run ▸</button>`
    $('.br-trail .br-end').addEventListener('click', () => endRun('ended'))

    // Map: earlier stops in green, the current one gold, the trail through them all. Highlights only
    // redraw the run's own countries — recolouring the whole map per hop would stall Firefox.
    const curNum = numericOf(cur)
    const earlier = run.stops.filter((s) => s !== cur).map(numericOf).filter((n): n is string => !!n)
    map.highlight([...earlier.map((id) => ({ id, tone: 'trail' as const })), ...(curNum ? [{ id: curNum }] : [])], { focus: false })
    if (curNum) {
      // Frame the neighbourhood: the current country and its nearby neighbours (not France's Brazil).
      const here = labelPoint(curNum)
      const near = neighborsOf(cur)
        .map(numericOf)
        .filter((n): n is string => !!n && !!here && distanceKm(here, labelPoint(n) ?? here) < NEIGHBOURHOOD_KM)
      if (focus) map.frameCountries([curNum, ...near])
    }
    map.setTrail(run.stops.map((s) => (numericOf(s) ? labelPoint(numericOf(s)!) : null)).filter((p): p is NonNullable<typeof p> => !!p))
  }

  function renderClock() {
    const left = Math.max(0, (endsAt - performance.now()) / 1000)
    const secs = Math.ceil(left)
    if (secs !== shownSecs) {
      shownSecs = secs
      const filled = Math.min(SEGMENTS, Math.ceil((left / BORDER_RUN_SECONDS) * SEGMENTS))
      segs.forEach((s, i) => s.classList.toggle('on', i < filled))
      timerEl.classList.toggle('urgent', secs <= 5)
      timerEl.setAttribute('aria-label', `${secs} seconds left`)
      secsEl.textContent = `${secs}s`
      if (phase === 'running' && secs > 0 && secs <= 5) sfx.tick(secs === 1)
    }
    return left
  }

  function tick() {
    if (phase !== 'running') return
    if (renderClock() <= 0) return endRun('time')
    raf = requestAnimationFrame(tick)
  }

  function say(text: string, tone: 'ok' | 'branch' | 'no' | 'used') {
    window.clearTimeout(feedbackTimer)
    feedback.className = `br-feedback ${tone}`
    feedback.innerHTML = text
    if (tone === 'no' || tone === 'used') replayClass($('.br-form'), 'shake-once')
    feedbackTimer = window.setTimeout(() => (feedback.textContent = ''), 2200)
  }

  // ---------- Play ----------

  function start() {
    phase = 'running'
    intro.innerHTML = ''
    input.disabled = false
    hopBtn.disabled = false
    input.focus({ preventScroll: true })
    endsAt = performance.now() + BORDER_RUN_SECONDS * 1000
    shownSecs = -1
    raf = requestAnimationFrame(tick)
  }

  function submit(text: string) {
    if (phase !== 'running' || !text.trim()) return
    const j = judge(run, text)
    input.value = '' // every answer clears the box, ready for the next name
    if (j.kind === 'unknown') {
      sfx.lock()
      return say(`✗ Couldn’t find a country called “${esc(text.trim())}”.`, 'no')
    }
    if (j.kind === 'used') {
      sfx.lock()
      return say(`${esc(j.country.name)} is already a stop. Try another neighbour.`, 'used')
    }
    if (j.kind === 'far') {
      sfx.miss()
      return say(`✗ ${esc(j.country.name)} isn’t a neighbour of ${esc(nameOf(run.current))}${run.stops.length > 1 ? ' or any earlier stop' : ''}.`, 'no')
    }

    run = advance(run, j)
    endsAt += j.seconds * 1000
    plusEl.textContent = `+${j.seconds}s`
    replayClass(plusEl, 'pop-plus')
    replayClass($('.hud-score'), 'bump')
    // The atlas: every country named is discovered. (No gold map flash here: it would animate a
    // detailed outline during every glide — see the performance rules in CLAUDE.md.)
    const fresh = discover([j.country.iso3], dateKey())
    newlyFound.push(...fresh)
    const isNew = fresh.length ? ' · <span class="br-new">✦ new in your atlas</span>' : ''
    if (j.kind === 'hop') {
      sfx.coin()
      say(`✓ <b>${esc(j.country.name)}</b>${j.sea ? ` · across the sea from ${esc(nameOf(j.from))}` : ''} · +${j.pts} · +${j.seconds} s${isNew}`, 'ok')
    } else {
      sfx.good()
      say(`↩ <b>${esc(j.country.name)}</b> branches${j.sea ? ' across the sea' : ''} from ${esc(nameOf(j.from))} · +${j.pts} · +${j.seconds} s${isNew}`, 'branch')
    }
    renderRun()

    bumpCounters({}, { borderBest: run.stops.length })
    const earned = checkStamps()
    if (earned.length) {
      newStamps.push(...earned)
      showStampToasts(root, earned)
    }
    if (networkComplete(run)) endRun('complete')
  }

  function endRun(why: 'time' | 'ended' | 'complete') {
    if (phase === 'over') return
    phase = 'over'
    cancelAnimationFrame(raf)
    input.disabled = true
    hopBtn.disabled = true
    timerEl.classList.remove('urgent')
    if (why === 'time') sfx.timeUp()
    // A run that never left the start country isn't worth remembering.
    const best = run.stops.length > 1 && recordBorderRun(difficulty, { score: run.score, countries: run.stops.length })
    later(why === 'time' && !reducedMotion() ? 700 : 0, () => {
      sfx.results()
      showPostcard(why, best)
    })
  }

  // ---------- Results ----------

  function showPostcard(why: 'time' | 'ended' | 'complete', newBest: boolean) {
    const missed = unusedNeighbors(run, run.current).map(nameOf)
    const found = newlyFound.map(nameOf)
    const best = getBorderBest(difficulty)
    overlay.hidden = false
    overlay.innerHTML = `
      <section class="px-panel postcard br-postcard rise" role="dialog" aria-label="Results">
        <header class="postcard-top">
          <div>
            <span class="eyebrow">${why === 'complete' ? 'Network complete!' : why === 'time' ? 'Time’s up' : 'Run over'}</span>
            <h2>Border Run · ${difficulty}</h2>
          </div>
        </header>
        <div class="postcard-score"><strong>${fmtInt(run.score)}</strong><span>pts · ${run.stops.length} ${run.stops.length === 1 ? 'country' : 'countries'}</span></div>
        <div class="postcard-title">★ ${runTitle(run.stops.length).toUpperCase()} ★</div>
        ${newBest ? '<p class="br-best new">New best at this difficulty!</p>' : best ? `<p class="br-best">Best: ${fmtInt(best.score)} pts · ${best.countries} countries</p>` : ''}
        <div class="br-trail br-trail-all">${run.stops.map((s, i) => `<span class="br-stop${i === run.stops.length - 1 ? ' now' : ''}"><b>${i + 1}</b>${esc(nameOf(s))}</span>`).join('<span class="br-arrow">→</span>')}</div>
        ${missed.length ? `<p class="br-missed">${esc(nameOf(run.current))}’s unused neighbours were: <b>${esc(missed.join(', '))}</b></p>` : ''}
        <p class="postcard-found">${
          found.length
            ? `◆ <b>${found.length} new ${found.length === 1 ? 'country' : 'countries'}</b> in your atlas: ${esc(found.join(', '))}`
            : 'No new countries this time — keep exploring.'
        }</p>
        ${newStamps.length ? `<p class="postcard-newstamps">${newStamps.map((st, i) => sealHtml(st, i)).join('')}<span>✦ New ${newStamps.length === 1 ? 'stamp' : 'stamps'}: <b>${esc(newStamps.map((st) => st.name).join(', '))}</b></span></p>` : ''}
        <div class="end-actions">
          <button class="px-btn-big share">Share ↗</button>
          <button class="px-btn-big alt again">Run again</button>
          <button class="px-btn-big alt go-home">Home</button>
        </div>
        <p class="share-status" aria-live="polite"></p>
        <pre class="share-fallback" hidden></pre>
      </section>`
    const url = `${location.host}${import.meta.env.BASE_URL}`.replace(/\/$/, '')
    const text = borderRunShare(GAME_NAME, run, url)
    const q = <T extends HTMLElement>(sel: string) => overlay.querySelector<T>(sel)!
    q('.share').addEventListener('click', async () => {
      const result = await shareOrCopy(text)
      const status = q('.share-status')
      if (result === 'copied') status.textContent = 'Copied! Paste it anywhere.'
      else if (result === 'failed') {
        status.textContent = 'Copy this:'
        q('.share-fallback').textContent = text
        q('.share-fallback').hidden = false
      }
    })
    q('.again').addEventListener('click', () => nav.borderRun(difficulty))
    q('.go-home').addEventListener('click', () => nav.home())
    q<HTMLButtonElement>('.share').focus({ preventScroll: true })
  }

  // ---------- Wiring ----------

  $('.br-form').addEventListener('submit', (e) => {
    e.preventDefault()
    submit(input.value)
  })
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && phase !== 'over') nav.home()
  }
  document.addEventListener('keydown', onKey)
  $('.leave').addEventListener('click', () => nav.home())
  wireSoundToggles(root)
  wireSettingsButtons(root, overlay)

  map.setDiscovered(new Set()) // a fresh, fogged map: only the run's countries are coloured in
  // Show the start country, then a 3-2-1 countdown (skipped with reduced motion); the clock starts on GO.
  renderRun()
  endsAt = performance.now() + BORDER_RUN_SECONDS * 1000
  renderClock()
  if (reducedMotion()) start()
  else {
    ;['3', '2', '1'].forEach((n, i) =>
      later(300 + i * COUNT_MS, () => {
        intro.innerHTML = `<span class="count-num">${n}</span>`
        sfx.count()
      }),
    )
    later(300 + 3 * COUNT_MS, () => {
      sfx.go()
      start()
    })
  }

  return () => {
    timers.forEach(clearTimeout)
    window.clearTimeout(feedbackTimer)
    cancelAnimationFrame(raf)
    document.removeEventListener('keydown', onKey)
    map.setTrail([])
    map.highlight([], { focus: false })
    overlay.hidden = true
    overlay.innerHTML = ''
  }
}
