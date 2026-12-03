import type { TextQuestion } from '../../../engine/types'
import { esc } from '../../dom'
import type { RoundView } from './types'

/** Type the answer (capitals, flag names). Typo-tolerant matching happens in engine/answers.ts. */
export const textRound: RoundView<TextQuestion> = {
  verb: 'Type it',

  mount(q, ctx) {
    if (q.image) {
      ctx.veil.hidden = false
      ctx.stage.innerHTML = `
        <figure class="flag-card">
          <img src="${q.image}" alt="Mystery flag" decoding="async" />
          <figcaption class="label">Mystery flag</figcaption>
        </figure>`
    }
    if (q.countryId && q.highlight === 'before') ctx.map.highlight([{ id: q.countryId }])
    ctx.dock.innerHTML = `
      <form class="answer-form">
        <label class="answer-field">
          <span class="label">${esc(q.inputLabel)}</span>
          <input type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" />
        </label>
        <button class="btn btn-accent" type="submit">Answer ↵</button>
      </form>`
    const input = ctx.dock.querySelector('input')!
    ctx.dock.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault()
      if (input.value.trim()) ctx.submit(input.value.trim())
    })
    if (ctx.finePointer) input.focus({ preventScroll: true })
  },

  reveal(q, _response, _outcome, ctx) {
    if (q.countryId && q.highlight === 'reveal') ctx.map.highlight([{ id: q.countryId }])
    if (q.answerPoint) ctx.map.showAnswer(q.answerPoint, { focus: false })
  },

  result(q, response, outcome) {
    const headline = outcome.timedOut ? "Time's up" : outcome.correct ? 'Correct!' : 'Not quite'
    let detail = esc(q.reveal)
    const a = esc(q.answers[0])
    detail = detail.replace(a, `<b>${a}</b>`)
    if (typeof response === 'string' && !outcome.correct) detail += ` · you typed “${esc(response)}”`
    return { headline, detail }
  },

  label(q) {
    const answer = q.answers[0]
    if (q.image) return `Flag → ${answer}`
    if (q.title === 'which country?') return `${q.prompt.replace(/ is the capital of$/, '')} → ${answer}`
    return `${q.title.replace(/\?$/, '')} → ${answer}`
  },
}
