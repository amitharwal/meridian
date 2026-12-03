import type { Outcome, Question, Response } from '../../../engine/types'
import type { WorldMap } from '../../../map/WorldMap'

/** What a round view can touch while a round is on screen. */
export interface RoundContext {
  /** The whole game screen (for querying elements the view rendered). */
  root: HTMLElement
  map: WorldMap
  /** Dims the map behind board overlays. */
  veil: HTMLElement
  /** Overlay area on top of the map (flag cards, compare cards, question cards). */
  stage: HTMLElement
  /** Controls area under the map (answer box, buttons). */
  dock: HTMLElement
  /** Submit the player's answer (once). */
  submit(response: Response): void
  /** True on mouse/trackpad devices — safe to auto-focus text boxes without popping a keyboard. */
  finePointer: boolean
}

/**
 * How one question type is played. Each type lives in its own file in this
 * folder and is registered in ./index.ts. To add a question type: add it to
 * engine/types.ts + engine/evaluate.ts, then write a RoundView here.
 */
export interface RoundView<Q extends Question = Question> {
  /** Short verb for the top-bar chip, e.g. "Drop a pin". */
  verb: string
  /** Build the board overlay and dock controls; call ctx.submit when answered. */
  mount(q: Q, ctx: RoundContext): RoundHandle | void
  /** Show the answer (map highlights, marking options…). */
  reveal(q: Q, response: Response, outcome: Outcome, ctx: RoundContext): void
  /** Result-card text. A headline may contain `<span class="km-count"></span>` to count up a distance. */
  result(q: Q, response: Response, outcome: Outcome): { headline: string; detail: string }
  /** Short label for the results postcard. */
  label(q: Q): string
}

/** Per-round state a view can hand back from mount(). */
export interface RoundHandle {
  /** Keyboard shortcuts while answering; return true if the key was used. */
  onKey?(e: KeyboardEvent): boolean
}
