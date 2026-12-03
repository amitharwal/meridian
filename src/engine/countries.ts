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

/** Trivia covers sovereign states: the 193 UN members. */
export const COUNTRIES: readonly Country[] = ALL.filter((c) => c.unMember && c.tier)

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
/** Every accepted capital spelling — decoys for typed capital answers. */
export const ALL_CAPITALS: readonly string[] = COUNTRIES.flatMap((c) => c.capital?.answers ?? [])
