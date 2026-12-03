import { STATS } from '../../../engine/stats'
import type { CompareQuestion } from '../../../engine/types'
import { esc, replayClass } from '../../dom'
import type { RoundView } from './types'

/** Higher or lower: two country cards over the map, both countries highlighted. Keys ← / →. */
export const compareRound: RoundView<CompareQuestion> = {
  verb: 'Pick one',

  mount(q, ctx) {
    ctx.map.highlight(
      q.sides.flatMap((s, i) => (s.countryId ? [{ id: s.countryId, tone: i === 0 ? ('a' as const) : ('b' as const) }] : [])),
      { focus: false },
    )
    ctx.veil.hidden = false
    ctx.veil.classList.add('light')
    const statLabel = STATS[q.stat].label
    ctx.stage.innerHTML = `
      <div class="compare">
        ${q.sides
          .map(
            (s, i) => `
          <button class="compare-card tone-${i === 0 ? 'a' : 'b'}" data-i="${i}">
            <span class="compare-band"></span>
            <span class="compare-body">
              ${s.flag ? `<img src="${s.flag}" alt="" decoding="async" />` : ''}
              <span class="compare-name">${esc(s.name)}</span>
              <span class="compare-stat"><span class="label">${statLabel}</span><strong class="compare-value">?</strong></span>
            </span>
          </button>`,
          )
          .join('<span class="compare-vs">vs</span>')}
      </div>`
    ctx.dock.innerHTML = `<div class="dock-hint">Tap a card · or press ← / →</div>`
    ctx.stage.querySelectorAll<HTMLButtonElement>('.compare-card').forEach((b) => b.addEventListener('click', () => ctx.submit(Number(b.dataset.i))))
    return {
      onKey(e) {
        const i = e.key === 'ArrowLeft' || e.key === '1' ? 0 : e.key === 'ArrowRight' || e.key === '2' ? 1 : -1
        if (i < 0) return false
        ctx.submit(i)
        return true
      },
    }
  },

  reveal(q, response, outcome, ctx) {
    ctx.stage.querySelectorAll<HTMLElement>('.compare-card').forEach((card, i) => {
      card.classList.toggle('is-correct', i === q.correct)
      card.classList.toggle('is-wrong', i === response && !outcome.correct)
      const v = card.querySelector<HTMLElement>('.compare-value')!
      v.textContent = q.sides[i].display
      replayClass(v, 'pop')
    })
  },

  result(q, _response, outcome) {
    const [a, b] = q.sides
    const headline = outcome.timedOut ? "Time's up" : outcome.correct ? 'Correct!' : 'Wrong'
    const detail = `${esc(a.name)}: <b>${esc(a.display)}</b> · ${esc(b.name)}: <b>${esc(b.display)}</b> <span class="src">World Bank, ${Math.max(a.year, b.year)}</span>`
    return { headline, detail }
  },

  label: (q) => `${q.sides[0].name} vs ${q.sides[1].name}`,
}
