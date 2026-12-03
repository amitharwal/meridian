import type { ChoiceQuestion } from '../../../engine/types'
import { esc } from '../../dom'
import type { RoundView } from './types'

/**
 * Pick one of four. Three layouts:
 *   picture options (flags)        → a row of pictures under the map, keys 1–4
 *   text options + a long question → a question card over the map, keys A–D (history)
 *   short text options             → a row of buttons under the map, keys 1–4 (borders)
 */
export const choiceRound: RoundView<ChoiceQuestion> = {
  verb: 'Pick one',

  mount(q, ctx) {
    if (q.countryId && q.highlight !== 'reveal') ctx.map.highlight([{ id: q.countryId }])
    const pictures = q.options.some((o) => o.image)
    const onCard = !pictures && !!q.question
    const keyLabel = (i: number) => (onCard ? 'ABCD'[i] : String(i + 1))

    const buttons = q.options
      .map((o, i) =>
        pictures
          ? `<button class="option option-pic" data-i="${i}" aria-label="Option ${i + 1}">
               <img src="${o.image}" alt="" decoding="async" /><span class="option-key">${keyLabel(i)}</span>
               <span class="option-label"${q.hideLabels ? ' hidden' : ''}>${esc(o.label)}</span>
             </button>`
          : `<button class="option option-text" data-i="${i}"><span class="option-key">${keyLabel(i)}</span><span>${esc(o.label)}</span></button>`,
      )
      .join('')

    if (onCard) {
      ctx.veil.hidden = false
      ctx.stage.innerHTML = `
        <section class="question-card">
          ${q.draft ? '<span class="draft-tag">Draft — not yet reviewed</span>' : ''}
          <p class="question-card-q">${esc(q.question!)}</p>
          <div class="options-grid">${buttons}</div>
        </section>`
      ctx.dock.innerHTML = `<div class="dock-hint">Press A–D · the source is shown with the answer</div>`
    } else {
      ctx.dock.innerHTML = `<div class="options-row ${pictures ? 'pics' : 'words'}" role="group" aria-label="Options">${buttons}</div>`
    }

    ctx.root.querySelectorAll<HTMLButtonElement>('.option').forEach((b) => b.addEventListener('click', () => ctx.submit(Number(b.dataset.i))))

    return {
      onKey(e) {
        const i = onCard ? 'abcd'.indexOf(e.key.toLowerCase()) : Number(e.key) - 1
        if (!(i >= 0 && i < q.options.length)) return false
        ctx.submit(i)
        return true
      },
    }
  },

  reveal(q, response, outcome, ctx) {
    ctx.root.querySelectorAll<HTMLElement>('.option').forEach((b, i) => {
      b.classList.toggle('is-correct', i === q.correct)
      b.classList.toggle('is-wrong', i === response && !outcome.correct)
      b.querySelector('.option-label')?.removeAttribute('hidden')
    })
    if (q.countryId && q.highlight === 'reveal') {
      ctx.map.highlight([{ id: q.countryId }])
      ctx.veil.classList.add('light')
    }
  },

  result(q, response, outcome) {
    const headline = outcome.timedOut ? "Time's up" : outcome.correct ? 'Correct!' : 'Wrong'
    let detail = esc(q.reveal)
    if (!outcome.correct && typeof response === 'number' && q.hideLabels) detail += ` · you picked ${esc(q.options[response].label)}`
    if (q.source) detail += ` · <a href="${esc(q.source.url)}" target="_blank" rel="noopener">Source: ${esc(q.source.name)}</a>`
    return { headline, detail }
  },

  label: (q) => (q.question ? q.title : q.hideLabels ? `Flag of ${q.title.replace(/\?$/, '')}` : `${q.prompt} ${q.title}`),
}
