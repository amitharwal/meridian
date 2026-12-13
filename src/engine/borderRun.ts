// Border Run: start in a country and keep naming countries that share a land border,
// against a 90-second clock that each hop extends. Pure rules — the screen is
// ui/game/BorderRun.ts.
//
// - A neighbour of the current stop is a HOP: full points, +3 s, and you move there.
// - A neighbour of an earlier stop is a BRANCH: half points, +1 s, and you continue from it
//   (so dead ends like Portugal never end a run).
// - Countries also neighbour across the sea (owner's decision, 2026-12-13), so islands like the UK,
//   Ireland or Australia can be reached: coasts within 500 km over water, plus a nearest-country
//   link for remote islands, so every country is in one network (data/generated/sea-links.json,
//   built by scripts/build-sea-links.mjs). A sea crossing scores exactly like a land border.
// - Only the game's countries count (UN members + observer states); territories are simply not stops.
import seaData from '../data/generated/sea-links.json'
import { isCorrect } from './answers'
import { ALL_COUNTRY_NAMES, COUNTRIES, countryByIso3, type Country } from './countries'
import { pick, type Rand } from './random'
import type { Difficulty } from './types'

export const BORDER_RUN_SECONDS = 90
export const HOP_SECONDS = 3
export const BRANCH_SECONDS = 1
export const HOP_POINTS: Record<Difficulty, number> = { easy: 100, medium: 150, hard: 200 }
/** Starting countries need at least this many neighbours, so the first hop is fair. */
const MIN_START_NEIGHBOURS = 3

/** Land neighbours that are countries in the game (ISO3). */
export function landNeighborsOf(iso3: string): string[] {
  return (countryByIso3(iso3)?.neighbors ?? []).filter((n) => countryByIso3(n))
}

const SEA = new Map<string, Set<string>>()
for (const { a, b } of seaData.links) {
  if (!countryByIso3(a) || !countryByIso3(b)) continue
  for (const [x, y] of [[a, b], [b, a]]) SEA.set(x, (SEA.get(x) ?? new Set()).add(y))
}

/** True when two countries neighbour only across the sea. */
export const isSeaLink = (a: string, b: string) => !!SEA.get(a)?.has(b) && !landNeighborsOf(a).includes(b)

/** Every Border Run neighbour: land borders first, then sea crossings (ISO3). */
export function neighborsOf(iso3: string): string[] {
  const land = landNeighborsOf(iso3)
  return [...land, ...[...(SEA.get(iso3) ?? [])].filter((n) => !land.includes(n)).sort()]
}

/** Connected LAND networks: country → network id. One huge network (French Guiana even joins France to Brazil), plus small pairs like Haiti–Dominican Republic. Used to pick fair starts. */
function components(): Map<string, number> {
  const comp = new Map<string, number>()
  let id = 0
  for (const c of COUNTRIES) {
    if (comp.has(c.iso3) || !landNeighborsOf(c.iso3).length) continue
    const stack = [c.iso3]
    comp.set(c.iso3, id)
    while (stack.length) {
      for (const n of landNeighborsOf(stack.pop()!)) {
        if (!comp.has(n)) {
          comp.set(n, id)
          stack.push(n)
        }
      }
    }
    id++
  }
  return comp
}
const COMPONENT = components()
const componentSize = (iso3: string) => {
  const id = COMPONENT.get(iso3)
  return id === undefined ? 0 : [...COMPONENT.values()].filter((v) => v === id).length
}

/** Countries a run can start from at this difficulty (tier, enough land neighbours, on a big landmass) — unchanged by sea crossings. */
export function startCandidates(difficulty: Difficulty): Country[] {
  return COUNTRIES.filter((c) => c.tier === difficulty && landNeighborsOf(c.iso3).length >= MIN_START_NEIGHBOURS && componentSize(c.iso3) > 10)
}

export interface Run {
  difficulty: Difficulty
  /** ISO3 codes in the order they were named; the first is the start. */
  stops: string[]
  /** Where the next hop is measured from. */
  current: string
  score: number
}

export function createRun(difficulty: Difficulty, rand: Rand = Math.random): Run {
  const start = pick(startCandidates(difficulty), rand).iso3
  return { difficulty, stops: [start], current: start, score: 0 }
}

export type Judgement =
  /** `sea`: the move crossed the sea rather than a land border (scored the same). */
  | { kind: 'hop' | 'branch'; country: Country; from: string; pts: number; seconds: number; sea: boolean }
  | { kind: 'used'; country: Country }
  | { kind: 'far'; country: Country }
  | { kind: 'unknown' }

/** Which UN member the player typed, typo-tolerantly (never "Austria" for "Australia"). */
export function matchCountry(input: string): Country | null {
  for (const c of COUNTRIES) {
    const decoys = ALL_COUNTRY_NAMES.filter((n) => !c.names.includes(n))
    if (isCorrect(input, c.names, decoys)) return c
  }
  return null
}

export function pointsFor(c: Country, branch: boolean): number {
  const base = HOP_POINTS[c.tier ?? 'hard']
  return branch ? Math.round(base / 2) : base
}

/** Judge a typed answer without changing the run. */
export function judge(run: Run, input: string): Judgement {
  const country = matchCountry(input)
  if (!country) return { kind: 'unknown' }
  if (run.stops.includes(country.iso3)) return { kind: 'used', country }
  const borders = neighborsOf(country.iso3)
  const sea = (from: string) => isSeaLink(from, country.iso3)
  if (borders.includes(run.current)) return { kind: 'hop', country, from: run.current, pts: pointsFor(country, false), seconds: HOP_SECONDS, sea: sea(run.current) }
  // Branch from the most recent stop it borders (by land or sea).
  const from = [...run.stops].reverse().find((s) => borders.includes(s))
  if (from) return { kind: 'branch', country, from, pts: pointsFor(country, true), seconds: BRANCH_SECONDS, sea: sea(from) }
  return { kind: 'far', country }
}

/** Apply a hop or branch: the country becomes a stop and the new current position. */
export function advance(run: Run, j: Extract<Judgement, { kind: 'hop' | 'branch' }>): Run {
  return { ...run, stops: [...run.stops, j.country.iso3], current: j.country.iso3, score: run.score + j.pts }
}

/** Unused neighbours of a stop. */
export function unusedNeighbors(run: Run, iso3: string): string[] {
  return neighborsOf(iso3).filter((n) => !run.stops.includes(n))
}

/** True when no stop has an unused neighbour left. With sea crossings every country is one network, so this means the whole world. */
export function networkComplete(run: Run): boolean {
  return run.stops.every((s) => unusedNeighbors(run, s).length === 0)
}

/** The postcard's title, by countries visited. */
export function runTitle(count: number): string {
  if (count >= 25) return 'Transcontinental'
  if (count >= 15) return 'Overland legend'
  if (count >= 10) return 'Continental drifter'
  if (count >= 6) return 'Backpacker'
  if (count >= 3) return 'Day tripper'
  return 'Stuck at customs'
}

/** Regional-indicator flag emoji for an ISO2 code ("FR" → 🇫🇷). */
export function flagEmoji(iso2: string): string {
  return String.fromCodePoint(...[...iso2.toUpperCase()].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65))
}

/** Spoiler-free-ish share text: score, count and the first ten flags. */
export function borderRunShare(name: string, run: Run, url: string): string {
  const flags = run.stops.slice(0, 10).map((s) => flagEmoji(countryByIso3(s)?.iso2 ?? 'UN'))
  const more = run.stops.length > 10 ? ` +${run.stops.length - 10}` : ''
  return [
    `${name} 🧭 Border Run (${run.difficulty}) · ${run.score.toLocaleString('en-US')} pts`,
    `${run.stops.length} countries ${flags.join('→')}${more}`,
    url,
  ].join('\n')
}
