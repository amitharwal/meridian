import type { Question, QuestionType } from '../../../engine/types'
import { choiceRound } from './choice'
import { compareRound } from './compare'
import { estimateRound } from './estimate'
import { pinRound } from './pin'
import { textRound } from './text'
import type { RoundView } from './types'

export type { RoundContext, RoundHandle, RoundView } from './types'

/** One view per question type. TypeScript errors here if a type is missing. */
const VIEWS: { [K in QuestionType]: RoundView<Extract<Question, { type: K }>> } = {
  pin: pinRound,
  text: textRound,
  choice: choiceRound,
  compare: compareRound,
  estimate: estimateRound,
}

export const viewFor = (q: Question) => VIEWS[q.type] as RoundView
