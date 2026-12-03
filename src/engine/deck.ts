// Deals questions for free play without repeats.
//
// Each template keeps a shuffled "bag" of every key it can ask about at the
// difficulty. A key comes out once per pass through the bag; keys the player has
// seen recently (passed in from storage) go to the back of the bag.
import { CATEGORIES, type Category, type CategoryChoice, type Difficulty, type Question } from './types'
import { type Rand, pick, shuffle, weighted } from './random'
import { isPlayable, templatesFor, type Template } from './templates'

export interface DeckOptions {
  category: CategoryChoice
  difficulty: Difficulty
  rand?: Rand
  /** Question keys (`template:key`) seen recently, e.g. in earlier sessions. */
  recent?: Iterable<string>
  /** Called with each drawn key, so the app can remember it. */
  onDraw?: (key: string) => void
}

/** Categories the "Mixed bag" tile draws from. */
export function mixedCategories(): Category[] {
  return CATEGORIES.filter(isPlayable)
}

export function createDeck({ category, difficulty: d, rand = Math.random, recent = [], onDraw }: DeckOptions): () => Question {
  const cats = category === 'mixed' ? mixedCategories() : [category]
  const seen = new Set(recent)
  const bags = new Map<string, string[]>()

  const nextKey = (t: Template): string => {
    let bag = bags.get(t.id)
    if (!bag?.length) {
      const keys = shuffle(t.keys(d), rand)
      // pop() takes from the end, so unseen keys go last.
      bag = [...keys.filter((k) => seen.has(`${t.id}:${k}`)), ...keys.filter((k) => !seen.has(`${t.id}:${k}`))]
      bags.set(t.id, bag)
    }
    return bag.pop()!
  }

  return () => {
    const cat = pick(cats, rand)
    const t = weighted(templatesFor(cat, d), (x) => x.weight, rand)
    const key = nextKey(t)
    const seenKey = `${t.id}:${key}`
    seen.add(seenKey)
    onDraw?.(seenKey)
    return t.make(key, d, rand)
  }
}

/** One question from a category with the given random source (used for the seeded daily). */
export function drawQuestion(category: Category, d: Difficulty, rand: Rand): Question {
  const t = weighted(templatesFor(category, d), (x) => x.weight, rand)
  return t.make(pick(t.keys(d), rand), d, rand)
}
