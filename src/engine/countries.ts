// The country database every question is generated from.
// Source file: src/data/generated/countries.json (built by `npm run data`).
import data from '../data/generated/countries.json'
import type { Difficulty, StatKey } from './types'

export interface Country {
  iso3: string
  iso2: string
  /** ISO 3166-1 numeric code; matches the map's shape ids. */
  numeric: string | null
  /** Display name. */
  name: string
  /** All accepted spellings for typed answers (first = display name). */
  names: string[]
  /** World Bank region, e.g. "Sub-Saharan Africa". */
  region: string
  unMember: boolean
  /** Has a shape on the world map. */
  onMap: boolean
  flag: boolean
  capital: { answers: string[]; lat: number; lon: number } | null
  stats: Partial<Record<StatKey, { value: number; year: number }>>
  /** ISO3 codes of countries sharing a land border. */
  neighbors: string[]
  /** Familiarity tier, assigned by the data build (scripts/build-data.mjs). */
  tier: Difficulty | null
}

export const DATA_SOURCES = data.sources
export const DATA_INDICATORS = data.indicators as Record<StatKey, string>

const ALL = data.countries as Country[]

/**
 * UN observer states played as countries too, with the tier they'd get (by GDP + population they
 * rank with the "hard" countries). Added at the owner's request on 2026-12-02. The Holy See, the
 * other observer state, isn't in the World Bank data. Kept here rather than in the data build so
 * adding one never needs a mid-day data refresh.
 */
const OBSERVER_STATES: Partial<Record<string, Difficulty>> = { PSE: 'hard' }

/** Trivia covers sovereign states: the 193 UN members plus the observer states above (194). */
export const COUNTRIES: readonly Country[] = ALL.flatMap((c) => {
  const observerTier = OBSERVER_STATES[c.iso3]
  if (observerTier) return [{ ...c, tier: observerTier }]
  return c.unMember && c.tier ? [c] : []
})

const BY_ISO3 = new Map(COUNTRIES.map((c) => [c.iso3, c]))
export const countryByIso3 = (iso3: string) => BY_ISO3.get(iso3)
const BY_NUMERIC = new Map(COUNTRIES.filter((c) => c.numeric).map((c) => [c.numeric!, c]))
/** UN member for an ISO numeric code (map shape id), if any. */
export const countryByNumeric = (numeric: string) => BY_NUMERIC.get(numeric)

export const inTier = (d: Difficulty) => (c: Country) => c.tier === d

export const flagUrl = (c: Country) => `${import.meta.env.BASE_URL}flags/${c.iso2}.svg`

/** Forest cover (% of land) by ISO numeric code, for every territory in the data — used to tint the map. */
export const FOREST_BY_NUMERIC: ReadonlyMap<string, number> = new Map(
  ALL.flatMap((c) => (c.numeric && c.stats.forest ? [[c.numeric, c.stats.forest.value] as [string, number]] : [])),
)

/** Every accepted country name — decoys for typed country answers. */
export const ALL_COUNTRY_NAMES: readonly string[] = COUNTRIES.flatMap((c) => c.names)

/**
 * Countries added after launch, and the first daily that may ask about them. Adding a country
 * reshuffles how every day's questions are drawn, so dailies before this date keep the old list
 * (never change a day that may already be in play). Free play and Border Run use every country.
 */
export const COUNTRY_SINCE: Readonly<Record<string, string>> = { PSE: '2026-12-04' }

let eraExcluded: ReadonlySet<string> = new Set()
let eraPool: readonly Country[] = COUNTRIES

/** The countries questions may use right now (all of them, except inside `withQuestionEra`). */
export const questionCountries = () => eraPool
/** An id for the current pool, for caches keyed on it. */
export const questionEraId = () => [...eraExcluded].sort().join(',')

/** Run `fn` with the question pool as it was on `dateKey` (countries added later left out). */
export function withQuestionEra<T>(dateKey: string, fn: () => T): T {
  const prev = [eraExcluded, eraPool] as const
  eraExcluded = new Set(Object.entries(COUNTRY_SINCE).filter(([, since]) => dateKey < since).map(([iso3]) => iso3))
  eraPool = eraExcluded.size ? COUNTRIES.filter((c) => !eraExcluded.has(c.iso3)) : COUNTRIES
  try {
    return fn()
  } finally {
    ;[eraExcluded, eraPool] = prev
  }
}
/** Every accepted capital spelling — decoys for typed capital answers. */
export const ALL_CAPITALS: readonly string[] = COUNTRIES.flatMap((c) => c.capital?.answers ?? [])
