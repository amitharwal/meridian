// The archive: a calendar of every daily expedition since launch. Missed days can be
// played late (recorded, but no streak); played days show their result and offer a
// practice replay that doesn't touch the record.
import type { Nav } from '../app/nav'
import { getAllDailies, type DailyRecord } from '../app/storage'
import { GAME_NAME } from '../brand'
import { addDays, dailyNumber, dailyQuestions, dateKey, keyToDate } from '../engine/daily'
import { shareText } from '../engine/share'
import { CATEGORY_INFO, iconSvg } from './categories'
import { esc, fmtInt } from './dom'
import { shareOrCopy } from './share'
import type { Shell } from './shell'

const LAUNCH_KEY = '2026-12-01'
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' })
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const SQUARE = { PERFECT: 'perfect', GREAT: 'great', GOOD: 'good', MISS: 'miss' } as const

/** How well a played day went, for colouring its cell. */
function tone(rec: DailyRecord): 'great' | 'good' | 'miss' {
  const avg = rec.score / 5
  return avg >= 700 ? 'great' : avg >= 350 ? 'good' : 'miss'
}

/** All months from launch to today, newest first, each as a list of day keys (null = padding). */
function months(today: string): { label: string; cells: (string | null)[] }[] {
  const out: { label: string; cells: (string | null)[] }[] = []
  let cursor = keyToDate(today)
  cursor = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  const launch = keyToDate(LAUNCH_KEY)
  while (cursor >= new Date(launch.getFullYear(), launch.getMonth(), 1)) {
    const first = dateKey(cursor)
    const pad = (cursor.getDay() + 6) % 7 // Monday-first weeks
    const cells: (string | null)[] = Array(pad).fill(null)
    for (let k = first; keyToDate(k).getMonth() === cursor.getMonth(); k = addDays(k, 1)) cells.push(k)
    out.push({ label: MONTH.format(cursor), cells })
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1)
  }
  return out
}

export function openArchive(shell: Shell, nav: Nav) {
  const today = dateKey()
  const records = getAllDailies()
  const overlay = shell.overlay
  const played = Object.keys(records).length
  const total = dailyNumber(today)

  const cell = (key: string | null) => {
    if (!key) return '<span class="cal-pad"></span>'
    const num = dailyNumber(key)
    const day = keyToDate(key).getDate()
    if (key < LAUNCH_KEY) return `<span class="cal-day before"><span class="cal-n">${day}</span></span>`
    if (key > today) return `<span class="cal-day future"><span class="cal-n">${day}</span></span>`
    const rec = records[key]
    const cls = ['cal-day', key === today ? 'today' : '', rec ? `played ${tone(rec)}` : 'open'].join(' ')
    return `<button class="${cls}" data-key="${key}" aria-label="Daily #${num}, ${DAY.format(keyToDate(key))}${rec ? `, ${rec.score} points` : ', not played'}">
      <span class="cal-n">${day}</span>
      <span class="cal-num">#${num}</span>
      <span class="cal-score">${rec ? fmtInt(rec.score) : key === today ? 'today' : 'play'}</span>
    </button>`
  }

  overlay.hidden = false
  overlay.innerHTML = `
    <section class="px-panel archive-panel rise" role="dialog" aria-label="Archive">
      <header class="panel-head">
        <h2>Archive</h2>
        <button class="px-icon close" aria-label="Close">✕</button>
      </header>
      <p class="panel-sub">${played} of ${total} expeditions played. Missed days can still be played — they just don't count toward your streak.</p>
      ${months(today)
        .map(
          (m) => `
        <div class="cal">
          <h3 class="cal-month">${m.label}</h3>
          <div class="cal-grid">
            ${WEEKDAYS.map((d) => `<span class="cal-wd">${d}</span>`).join('')}
            ${m.cells.map(cell).join('')}
          </div>
        </div>`,
        )
        .join('')}
      <div class="cal-detail" aria-live="polite"></div>
    </section>`

  const $ = <T extends HTMLElement>(sel: string) => overlay.querySelector<T>(sel)!
  const detail = $('.cal-detail')
  const close = () => {
    overlay.hidden = true
    overlay.innerHTML = ''
    document.removeEventListener('keydown', onKey)
  }
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
  document.addEventListener('keydown', onKey)
  $('.close').addEventListener('click', close)

  const start = (key: string, opts: { practice?: boolean }) => {
    close()
    nav.play({
      mode: 'daily',
      key,
      number: dailyNumber(key),
      questions: dailyQuestions(key),
      archive: key !== today,
      practice: opts.practice,
    })
  }

  overlay.querySelectorAll<HTMLButtonElement>('.cal-day[data-key]').forEach((btn) =>
    btn.addEventListener('click', () => {
      overlay.querySelectorAll('.cal-day.selected').forEach((b) => b.classList.remove('selected'))
      btn.classList.add('selected')
      const key = btn.dataset.key!
      const num = dailyNumber(key)
      const rec = records[key]
      const cats = dailyQuestions(key).map((q) => CATEGORY_INFO[q.category])
      const when = key === today ? 'Today' : DAY.format(keyToDate(key))
      detail.innerHTML = rec
        ? `
          <div class="cd-head"><b>Daily #${num}</b><span>${esc(when)}${rec.late ? ' · played late' : ''}</span></div>
          <div class="cd-row">
            <strong class="cd-score">${fmtInt(rec.score)} pts</strong>
            ${rec.rounds ? `<div class="grade-row">${rec.rounds.map((r) => `<span class="sq sq-${SQUARE[r.grade]}" title="${CATEGORY_INFO[r.category].name}: ${r.grade}">${iconSvg(CATEGORY_INFO[r.category].icon, 14)}</span>`).join('')}</div>` : ''}
          </div>
          <div class="cd-actions">
            ${rec.rounds ? '<button class="px-btn-big share-day">Share ↗</button>' : ''}
            <button class="px-btn-big alt practice">Practice replay</button>
          </div>
          <p class="cd-status"></p>`
        : `
          <div class="cd-head"><b>Daily #${num}</b><span>${esc(when)}</span></div>
          <div class="stops-row">${cats.map((c, i) => `<span class="stop"><span class="stop-n">${i + 1}</span>${iconSvg(c.icon, 14)}<span>${c.name}</span></span>`).join('')}</div>
          <div class="cd-actions"><button class="px-btn-big play-day">${key === today ? 'Set off ▶' : `Play #${num} ▶`}</button></div>`
      detail.querySelector('.play-day')?.addEventListener('click', () => start(key, {}))
      detail.querySelector('.practice')?.addEventListener('click', () => start(key, { practice: true }))
      detail.querySelector('.share-day')?.addEventListener('click', async () => {
        const url = `${location.host}${import.meta.env.BASE_URL}`.replace(/\/$/, '')
        const late = rec?.late ? ' (archive)' : ''
        const result = await shareOrCopy(shareText(`${GAME_NAME} #${num}${late} · ${fmtInt(rec!.score)} pts`, rec!.rounds!, url))
        detail.querySelector('.cd-status')!.textContent = result === 'copied' ? 'Copied! Paste it anywhere.' : result === 'failed' ? 'Couldn’t copy — try again.' : ''
      })
      detail.scrollIntoView({ block: 'nearest' })
    }),
  )

  // Start with today selected so the panel never opens empty.
  overlay.querySelector<HTMLButtonElement>(`.cal-day[data-key="${today}"]`)?.click()
}
