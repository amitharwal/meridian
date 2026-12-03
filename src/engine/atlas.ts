// The player's atlas: countries get "discovered" by answering questions about them well.
// Pure rules here; persistence lives in app/storage.ts.
import { COUNTRIES } from './countries'
import type { Outcome, Question } from './types'

export const ATLAS_TOTAL = COUNTRIES.length

/** Countries a round discovers: everything the question was about, if the answer was good (not a MISS). */
export function discoveriesFrom(q: Question, outcome: Outcome): string[] {
  return outcome.grade === 'MISS' ? [] : (q.about ?? [])
}

/** Progress per World Bank region, for the atlas panel. */
export function regionProgress(discovered: ReadonlySet<string>): { region: string; found: number; total: number }[] {
  const byRegion = new Map<string, { found: number; total: number }>()
  for (const c of COUNTRIES) {
    const r = byRegion.get(c.region) ?? { found: 0, total: 0 }
    r.total++
    if (discovered.has(c.iso3)) r.found++
    byRegion.set(c.region, r)
  }
  return [...byRegion].map(([region, v]) => ({ region, ...v })).sort((a, b) => b.total - a.total)
}
