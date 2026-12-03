// Registry of every question template. Add new templates here.
import type { Category, Difficulty } from '../types'
import { capitalOf, countryOfCapital } from './capitals'
import { flagName, flagPick } from './flags'
import { historyTemplate } from './history'
import { NUMBER_TEMPLATES } from './numbers'
import { neighbor, whereCapital, whereCountry } from './places'
import type { Template } from './template'

export type { Template } from './template'

export const TEMPLATES: readonly Template[] = [
  whereCapital,
  whereCountry,
  neighbor,
  capitalOf,
  countryOfCapital,
  flagName,
  flagPick,
  ...NUMBER_TEMPLATES,
  historyTemplate,
]

/** Templates in a category that have something to ask at this difficulty. */
export function templatesFor(category: Category, d: Difficulty): Template[] {
  return TEMPLATES.filter((t) => t.category === category && t.keys(d).length > 0)
}

/** A category is playable when every difficulty has at least one question. */
export function isPlayable(category: Category): boolean {
  return (['easy', 'medium', 'hard'] as Difficulty[]).every((d) => templatesFor(category, d).length > 0)
}

/** How many distinct questions a category can produce at a difficulty (numbers pair up, so this is a floor). */
export function poolSize(category: Category, d: Difficulty): number {
  return templatesFor(category, d).reduce((n, t) => n + t.keys(d).length, 0)
}
