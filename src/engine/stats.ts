// How each World Bank statistic is asked about, compared and scored.
// To add a statistic: add its indicator in scripts/build-data.mjs, run `npm run data`,
// then describe it here. Nothing else needs to change — templates are generated per stat.
import type { Country } from './countries'
import type { Category, Difficulty, StatKey } from './types'

export interface StatInfo {
  label: string
  /** Which home-screen category asks about it. */
  category: Extract<Category, 'people' | 'economy' | 'land'>
  /** Estimate prompt: "<estimate> <Country>?" */
  estimate: string
  /** Higher-or-lower prompt. */
  compare: string
  /** Unit shown next to the estimate box. */
  unit: string
  /** Example input shown under the estimate box. */
  example: string
  /** 'log' for magnitudes (closeness by ratio), 'linear' for rates and percentages. */
  scale: 'log' | 'linear'
  /** Linear stats: an estimate this far off scores 0. */
  tolerance?: number
  /** Higher-or-lower gap per difficulty: ratio for log stats, absolute difference for linear. */
  gaps: Record<Difficulty, [number, number]>
  /** Plausible range for typed estimates; outside it the input is treated as unreadable. */
  range: [number, number]
  format: (v: number) => string
}

/** Only figures from this year on are used, so questions are never badly out of date. */
export const MIN_STAT_YEAR = 2018

const LOG_GAPS: StatInfo['gaps'] = { easy: [3, Infinity], medium: [1.5, 3], hard: [1.12, 1.5] }
const PCT_GAPS: StatInfo['gaps'] = { easy: [25, Infinity], medium: [10, 25], hard: [3, 10] }

export function shortNumber(n: number): string {
  if (n >= 1e12) return `${(n / 1e12).toFixed(n >= 1e13 ? 1 : 2)} trillion`
  if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e11 ? 0 : 1)} billion`
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)} million`
  return Math.round(n).toLocaleString('en-US')
}
const pct = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}%`

export const STATS: Record<StatKey, StatInfo> = {
  population: {
    label: 'Population', category: 'people', estimate: 'What is the population of', compare: 'Which has more people?',
    unit: 'PEOPLE', example: 'TRY 40M · 1.2B · 650K', scale: 'log', gaps: LOG_GAPS, range: [1, 2e10],
    format: (v) => `${shortNumber(v)} people`,
  },
  lifeExpectancy: {
    label: 'Life expectancy', category: 'people', estimate: 'What is the life expectancy in', compare: 'Which has the higher life expectancy?',
    unit: 'YEARS', example: 'IN YEARS, E.G. 72.5', scale: 'linear', tolerance: 15,
    gaps: { easy: [8, Infinity], medium: [4, 8], hard: [1.5, 4] }, range: [1, 130], format: (v) => `${v.toFixed(1)} years`,
  },
  fertility: {
    label: 'Fertility rate', category: 'people', estimate: 'How many children per woman in', compare: 'Which has the higher fertility rate?',
    unit: 'BIRTHS', example: 'BIRTHS PER WOMAN, E.G. 2.1', scale: 'linear', tolerance: 3,
    gaps: { easy: [2, Infinity], medium: [0.8, 2], hard: [0.3, 0.8] }, range: [0.1, 15], format: (v) => `${v.toFixed(1)} births per woman`,
  },
  urban: {
    label: 'Urban population', category: 'people', estimate: 'What % of people live in cities in', compare: 'Which is more urban?',
    unit: '%', example: 'PERCENT, E.G. 55', scale: 'linear', tolerance: 40, gaps: PCT_GAPS, range: [0, 100], format: pct,
  },
  density: {
    label: 'Population density', category: 'people', estimate: 'How many people per km² in', compare: 'Which is more densely populated?',
    unit: 'PER KM²', example: 'PEOPLE PER KM², E.G. 120', scale: 'log', gaps: LOG_GAPS, range: [0.01, 1e5],
    format: (v) => `${v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString('en-US')} people/km²`,
  },
  over65: {
    label: 'Population aged 65+', category: 'people', estimate: 'What % of people are 65 or older in', compare: 'Which has an older population?',
    unit: '%', example: 'PERCENT, E.G. 12', scale: 'linear', tolerance: 15,
    gaps: { easy: [10, Infinity], medium: [4, 10], hard: [1.5, 4] }, range: [0, 100], format: pct,
  },
  gdp: {
    label: 'GDP', category: 'economy', estimate: 'What is the GDP of', compare: 'Which has the larger economy (GDP)?',
    unit: 'US$', example: 'TRY 300B · 1.2T', scale: 'log', gaps: LOG_GAPS, range: [1, 1e15], format: (v) => `$${shortNumber(v)}`,
  },
  gdpPerCapita: {
    label: 'GDP per person', category: 'economy', estimate: 'What is the GDP per person in', compare: 'Which has the higher GDP per person?',
    unit: 'US$', example: 'TRY 12K · 45000', scale: 'log', gaps: LOG_GAPS, range: [1, 1e7], format: (v) => `$${shortNumber(v)}`,
  },
  internet: {
    label: 'Internet users', category: 'economy', estimate: 'What % of people use the internet in', compare: 'Which has more people online (share)?',
    unit: '%', example: 'PERCENT, E.G. 70', scale: 'linear', tolerance: 40, gaps: PCT_GAPS, range: [0, 100], format: pct,
  },
  area: {
    label: 'Land area', category: 'land', estimate: 'What is the land area of', compare: 'Which has more land area?',
    unit: 'KM²', example: 'TRY 650K · 1.2M', scale: 'log', gaps: LOG_GAPS, range: [0.1, 1e8],
    format: (v) => `${shortNumber(v)} km²`,
  },
  forest: {
    label: 'Forest cover', category: 'land', estimate: 'What % of the land is forest in', compare: 'Which has more forest cover?',
    unit: '%', example: 'PERCENT, E.G. 30', scale: 'linear', tolerance: 40, gaps: PCT_GAPS, range: [0, 100], format: pct,
  },
}

export const STAT_KEYS = Object.keys(STATS) as StatKey[]

/** A country's figure for a statistic, or null if missing or older than MIN_STAT_YEAR. */
export function statOf(c: Country, key: StatKey): { value: number; year: number } | null {
  const s = c.stats[key]
  return s && s.year >= MIN_STAT_YEAR ? s : null
}
