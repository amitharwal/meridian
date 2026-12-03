// The daily challenge: same questions for everyone on a given (local) calendar day.
import { drawQuestion } from './deck'
import { seeded, shuffle } from './random'
import { DAILY_ROUNDS } from './scoring'
import { isPlayable } from './templates'
import { HISTORY_IS_DRAFT_ONLY } from './templates/history'
import { CATEGORIES, type Difficulty, type Question } from './types'

/** Day #1 of the daily challenge. */
const LAUNCH = new Date(2026, 11, 1)
const DAY_MS = 86_400_000

/** Local calendar date as YYYY-MM-DD — everyone gets a new daily at their own midnight. */
export function dateKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function keyToDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(key: string, n: number): string {
  const d = keyToDate(key)
  d.setDate(d.getDate() + n)
  return dateKey(d)
}

export function dailyNumber(key = dateKey()): number {
  return Math.round((keyToDate(key).getTime() - LAUNCH.getTime()) / DAY_MS) + 1
}

export function msUntilNextDaily(now = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return next.getTime() - now.getTime()
}

/** Categories the daily draws from. Unreviewed (draft-only) history never appears in the daily. */
export function dailyCategories() {
  return CATEGORIES.filter((c) => isPlayable(c) && !(c === 'history' && HISTORY_IS_DRAFT_ONLY))
}

/** Five rounds from five different categories, mixed difficulty. */
export function dailyQuestions(key = dateKey()): Question[] {
  // Seed kept from the working title (GeoTrivia) so dailies stay stable across the rename.
  const rand = seeded(`geotrivia:${key}`)
  const cats = shuffle(dailyCategories(), rand).slice(0, DAILY_ROUNDS)
  const diffs = shuffle<Difficulty>(['easy', 'easy', 'medium', 'medium', 'hard'], rand)
  return cats.map((cat, i) => drawQuestion(cat, diffs[i % diffs.length], rand))
}
