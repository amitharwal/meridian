import { parseNumber } from '../../../engine/answers'
import { STATS } from '../../../engine/stats'
import type { EstimateQuestion } from '../../../engine/types'
import { esc, fmtInt, replayClass } from '../../dom'
import type { RoundView } from './types'

/** Guess the number. Accepts shorthand ("35m", "1.2b") and reads it back as you type. */
export const estimateRound: RoundView<EstimateQuestion> = {
  verb: 'Estimate',

  mount(q, ctx) {
    const info = STATS[q.stat]
    if (q.countryId) ctx.map.highlight([{ id: q.countryId }])
    if (q.flag) ctx.stage.innerHTML = `<figure class="flag-mini"><img src="${q.flag}" alt="Flag of ${esc(q.title)}" decoding="async" /></figure>`
    ctx.dock.innerHTML = `
      <form class="answer-form estimate-form">
        <div class="estimate-row">
          <label class="answer-field">
            <span class="label">Estimate</span>
            <input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" enterkeyhint="done" />
            <span class="readback">${info.unit}</span>
          </label>
          <button class="btn btn-accent" type="submit">Guess ↵</button>
        </div>
        <span class="estimate-help">${info.example} — the closer, the more points</span>
      </form>`
    const input = ctx.dock.querySelector('input')!
    const readback = ctx.dock.querySelector<HTMLElement>('.readback')!
    const [min, max] = info.range
    const read = () => {
      const n = parseNumber(input.value)
      return n !== null && n >= min && n <= max ? n : null
    }
    input.addEventListener('input', () => {
      const n = read()
      const blank = !input.value.trim()
      readback.textContent = blank ? info.unit : n === null ? '?' : `= ${info.scale === 'log' && info.unit !== 'US$' ? `${fmtInt(n)} ${info.unit}` : info.format(n)}`
      readback.classList.toggle('bad', !blank && n === null)
    })
    ctx.dock.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault()
      const n = read()
      if (n !== null) ctx.submit(n)
      else replayClass(readback, 'shake-once')
    })
    if (ctx.finePointer) input.focus({ preventScroll: true })
  },

  reveal() {
    // The country is already highlighted; the result card shows the true figure.
  },

  result(q, response, outcome) {
    const info = STATS[q.stat]
    const headline = outcome.timedOut ? "Time's up" : outcome.grade === 'PERFECT' ? 'Spot on!' : outcome.summary.toLowerCase()
    let detail = `Actually <b>${esc(q.display)}</b> <span class="src">World Bank, ${q.year}</span>`
    if (typeof response === 'number') detail += ` · you said ${esc(info.format(response))}`
    return { headline, detail }
  },

  label: (q) => `${q.title.replace(/\?$/, '')}: ${STATS[q.stat].label}`,
}
