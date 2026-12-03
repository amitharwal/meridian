// History questions. Unlike every other category these can't be generated from
// country data, so they are curated content in src/data/history.json — each with
// a cited source and a review status:
//   status 'draft'    → playable on the local dev server only, for review
//   status 'approved' → ships to the live site
//   source.checked    → how the source was verified: 'fact' (fact found on the page),
//                       'exists' (page exists, text not readable by script), 'none' (verify by hand)
import items from '../../data/history.json'
import { countryByNumeric } from '../countries'
import { shuffle } from '../random'
import type { Difficulty } from '../types'
import type { Template } from './template'

export interface HistoryItem {
  id: string
  status: 'draft' | 'approved'
  difficulty: Difficulty
  topic: string
  prompt: string
  answer: string
  wrong: [string, string, string]
  countryId?: string
  source: { name: string; url: string; checked: 'fact' | 'exists' | 'none' }
}

export const HISTORY_ITEMS = items as HistoryItem[]

/** Approved questions, plus drafts when running the local dev server. */
export const LIVE_HISTORY = HISTORY_ITEMS.filter((h) => h.status === 'approved' || import.meta.env.DEV)
export const HISTORY_IS_DRAFT_ONLY = !HISTORY_ITEMS.some((h) => h.status === 'approved')

const byId = new Map(HISTORY_ITEMS.map((h) => [h.id, h]))

export const historyTemplate: Template = {
  id: 'history',
  category: 'history',
  weight: 1,
  keys(d) {
    const atLevel = LIVE_HISTORY.filter((h) => h.difficulty === d)
    return (atLevel.length ? atLevel : LIVE_HISTORY).map((h) => h.id)
  },
  make(key, d, rand) {
    const h = byId.get(key)
    if (!h) throw new Error(`history: unknown item ${key}`)
    const options = shuffle([h.answer, ...h.wrong], rand)
    return {
      type: 'choice',
      id: `history:${h.id}`,
      category: 'history',
      difficulty: d,
      prompt: 'History',
      title: h.topic,
      question: h.prompt,
      options: options.map((label) => ({ label })),
      correct: options.indexOf(h.answer),
      countryId: h.countryId,
      about: h.countryId && countryByNumeric(h.countryId) ? [countryByNumeric(h.countryId)!.iso3] : [],
      highlight: 'reveal',
      reveal: `Answer: ${h.answer}`,
      source: { name: h.source.name, url: h.source.url },
      draft: h.status === 'draft',
    }
  },
}
