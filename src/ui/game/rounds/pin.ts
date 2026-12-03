import type { LatLon, PinQuestion } from '../../../engine/types'
import { esc, replayClass } from '../../dom'
import { sfx } from '../../sound'
import type { RoundView } from './types'

/** Drop a pin, then LOCK IN (or press Enter). */
export const pinRound: RoundView<PinQuestion> = {
  verb: 'Drop a pin',

  mount(_q, ctx) {
    let guess: LatLon | null = null
    ctx.dock.innerHTML = `<button class="btn btn-accent lockin" disabled>Tap the map</button>`
    const lock = ctx.dock.querySelector<HTMLButtonElement>('.lockin')!
    lock.addEventListener('click', () => guess && ctx.submit(guess))
    ctx.map.pickEnabled = true
    ctx.map.onPick = (p) => {
      guess = p
      sfx.pin()
      if (lock.disabled) {
        lock.disabled = false
        lock.textContent = 'Lock in ↵'
        replayClass(lock, 'pop')
      }
    }
    return {
      onKey(e) {
        if (e.key !== 'Enter' || !guess) return false
        ctx.submit(guess)
        return true
      },
    }
  },

  reveal(q, _response, outcome, ctx) {
    if (q.target.kind === 'country') {
      ctx.map.highlight([{ id: q.target.countryId }], { focus: outcome.timedOut || outcome.km === 0 })
      if (!outcome.timedOut && outcome.km! > 0) ctx.map.showAnswer(outcome.nearest!)
    } else {
      ctx.map.showAnswer(q.target.at)
    }
  },

  result(q, _response, outcome) {
    if (outcome.timedOut) return { headline: "Time's up", detail: esc(q.answerLabel) }
    if (outcome.km === 0) return { headline: 'Bullseye!', detail: `Inside ${esc(q.answerLabel)}` }
    return { headline: `<span class="km-count"></span> off`, detail: esc(q.answerLabel) }
  },

  label: (q) => q.title.replace(/\?$/, ''),
}
