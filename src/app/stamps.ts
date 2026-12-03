// Passport stamps glue: gathers the player's saved facts, awards newly earned stamps
// (rules in engine/achievements.ts) and records per-round tallies.
import { regionProgress } from '../engine/atlas'
import { earnedStamps, STAMPS, type Counters, type Stamp } from '../engine/achievements'
import { dateKey } from '../engine/daily'
import type { Outcome, Question } from '../engine/types'
import { awardStamps, bumpCounters, getAllDailies, getCounters, getDiscovered, getStats } from './storage'

/** Pins this close to the answer (or inside the country) count as a bullseye. */
export const BULLSEYE_KM = 25

/** Award any stamps the saved progress now satisfies; returns the new ones. */
export function checkStamps(): Stamp[] {
  const today = dateKey()
  const found = new Set(Object.keys(getDiscovered()))
  const dailies = Object.values(getAllDailies())
  const ids = earnedStamps({
    counters: getCounters(),
    discovered: found.size,
    regionsComplete: regionProgress(found).filter((r) => r.total > 0 && r.found >= r.total).length,
    dailiesPlayed: dailies.length,
    bestStreak: getStats(today).best,
    bestDailyScore: Math.max(0, ...dailies.map((d) => d.score)),
  })
  const fresh = awardStamps(ids, today)
  return STAMPS.filter((s) => fresh.includes(s.id))
}

/** Tally one finished round toward the passport. `runLength` = rounds survived so far in free play. */
export function recordRound(q: Question, outcome: Outcome, runLength?: number) {
  const add: Partial<Counters> = { rounds: 1 }
  if (outcome.grade === 'PERFECT') add.perfects = 1
  if (q.type === 'pin' && !outcome.timedOut && outcome.km !== undefined && outcome.km <= BULLSEYE_KM) add.bullseyes = 1
  const right = outcome.correct ?? outcome.grade !== 'MISS'
  if (right && q.category === 'flags') add.flagsRight = 1
  if (right && q.category === 'capitals') add.capitalsRight = 1
  if (right && q.category === 'history') add.historyRight = 1
  if ((q.type === 'compare' || q.type === 'estimate') && outcome.grade !== 'MISS') add.numbersGood = 1
  bumpCounters(add, runLength ? { bestRun: runLength } : {})
}
