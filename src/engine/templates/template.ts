import { COUNTRIES, questionCountries, questionEraId, type Country } from '../countries'
import type { Rand } from '../random'
import type { Category, Difficulty, Question } from '../types'

/**
 * A question template: turns one "key" (usually a country's ISO3 code) into a
 * question. Templates never hard-code questions — they enumerate everything they
 * can ask about via `keys()`, and the deck draws keys without repeats.
 *
 * To add a new kind of question: write a template (usually with `countryTemplate`)
 * and add it to TEMPLATES in ./index.ts.
 */
export interface Template {
  /** Unique id. Question ids are `${id}:${key}`. */
  id: string
  category: Category
  /** Relative frequency within its category. */
  weight: number
  /** Everything this template can ask about at a difficulty. */
  keys(d: Difficulty): readonly string[]
  make(key: string, d: Difficulty, rand: Rand): Question
}

/** Template over countries: eligible countries in the difficulty's tier become keys. */
export function countryTemplate(t: {
  id: string
  category: Category
  weight?: number
  /** Extra filter beyond the tier (e.g. "has a capital"). */
  eligible: (c: Country, d: Difficulty) => boolean
  make: (c: Country, d: Difficulty, rand: Rand, id: string) => Question
}): Template {
  const cache = new Map<string, string[]>()
  return {
    id: t.id,
    category: t.category,
    weight: t.weight ?? 1,
    keys(d) {
      const k = `${d}|${questionEraId()}`
      if (!cache.has(k)) cache.set(k, questionCountries().filter((c) => c.tier === d && t.eligible(c, d)).map((c) => c.iso3))
      return cache.get(k)!
    },
    make(key, d, rand) {
      const c = COUNTRIES.find((x) => x.iso3 === key)
      if (!c) throw new Error(`${t.id}: unknown country ${key}`)
      const q = t.make(c, d, rand, `${t.id}:${key}`)
      return { ...q, about: q.about ?? [c.iso3] }
    },
  }
}
