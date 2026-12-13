import { describe, expect, it } from 'vitest'
import { isCorrect, parseNumber } from '../src/engine/answers'
import { discoveriesFrom, regionProgress, ATLAS_TOTAL } from '../src/engine/atlas'
import { COUNTRIES, DATA_INDICATORS, countryByIso3 } from '../src/engine/countries'
import { dailyCategories, dailyQuestions, addDays, dailyNumber } from '../src/engine/daily'
import { createDeck, mixedCategories } from '../src/engine/deck'
import { evaluate } from '../src/engine/evaluate'
import { countryAt, distanceKm, distanceToCountry, shapeOf } from '../src/engine/geo'
import { seeded } from '../src/engine/random'
import { estimateBase, pinBase } from '../src/engine/scoring'
import { STATS, STAT_KEYS } from '../src/engine/stats'
import { TEMPLATES, isPlayable, poolSize } from '../src/engine/templates'
import { HISTORY_ITEMS } from '../src/engine/templates/history'
import { CATEGORIES, DIFFICULTIES, type Question } from '../src/engine/types'

const names = (iso3: string) => countryByIso3(iso3)!.names
const decoysFor = (iso3: string) => COUNTRIES.flatMap((c) => (c.iso3 === iso3 ? [] : c.names))

describe('data', () => {
  it('covers the 193 UN members plus Palestine, each with a tier', () => {
    expect(COUNTRIES).toHaveLength(194)
    expect(COUNTRIES.filter((c) => !c.unMember).map((c) => c.iso3)).toEqual(['PSE'])
    expect(COUNTRIES.every((c) => c.tier)).toBe(true)
  })
  it('describes exactly the statistics the data build fetches', () => {
    expect([...STAT_KEYS].sort()).toEqual(Object.keys(DATA_INDICATORS).sort())
  })
  it('has a map shape for every country marked onMap', () => {
    for (const c of COUNTRIES.filter((c) => c.onMap)) expect(shapeOf(c.numeric!), c.iso3).toBeTruthy()
  })
})

describe('answer matching', () => {
  it('forgives typos and accents', () => {
    expect(isCorrect('australa', names('AUS'), decoysFor('AUS'))).toBe(true)
    expect(isCorrect('BRASÍLIA', ['Brasília'])).toBe(true)
    expect(isCorrect('ulan bator', ['Ulaanbaatar', 'Ulan Bator'])).toBe(true)
    expect(isCorrect('Ivory Coast', names('CIV'))).toBe(true)
  })
  it('rejects answers closer to a different country', () => {
    expect(isCorrect('austria', names('AUS'), decoysFor('AUS'))).toBe(false)
    expect(isCorrect('slovenia', names('SVK'), decoysFor('SVK'))).toBe(false)
    expect(isCorrect('nigeria', names('NER'), decoysFor('NER'))).toBe(false)
  })
  it('requires short answers to be exact', () => {
    expect(isCorrect('lama', ['Lima'])).toBe(false)
    expect(isCorrect('', ['Lima'])).toBe(false)
  })
  it('parses number shorthand', () => {
    expect(parseNumber('212m')).toBe(212e6)
    expect(parseNumber('1.2 billion')).toBeCloseTo(1.2e9)
    expect(parseNumber('$1.6T')).toBeCloseTo(1.6e12)
    expect(parseNumber('45,000')).toBe(45000)
    expect(parseNumber('abc')).toBeNull()
  })
})

describe('scoring', () => {
  it('scores pins by distance', () => {
    expect(pinBase(0)).toBe(1000)
    expect(pinBase(312)).toBeGreaterThan(650)
    expect(pinBase(1500)).toBeLessThan(200)
  })
  it('scores estimates by closeness', () => {
    expect(estimateBase(100, 100, 'log')).toBe(1000)
    expect(estimateBase(1000, 100, 'log')).toBe(0)
    expect(estimateBase(70, 75, 'linear', 15)).toBe(667)
  })
  it('gives full marks for a pin inside the target country', () => {
    const fra = countryByIso3('FRA')!
    const inParis = distanceToCountry({ lat: 48.86, lon: 2.35 }, fra.numeric!)
    expect(inParis.km).toBe(0)
    const inMadrid = distanceToCountry({ lat: 40.42, lon: -3.7 }, fra.numeric!)
    expect(inMadrid.km).toBeGreaterThan(200)
    expect(inMadrid.km).toBeLessThan(600)
  })
  it('scores pins against the whole country, not a same-coded islet (Australia vs Ashmore Reef)', () => {
    const aus = countryByIso3('AUS')!.numeric!
    expect(distanceToCountry({ lat: -23.7, lon: 133.88 }, aus).km).toBe(0) // Alice Springs
    expect(countryAt({ lat: -33.87, lon: 151.2 })).toBe(aus) // Sydney
  })
  it('measures great-circle distance', () => {
    expect(distanceKm({ lat: -13.1631, lon: -72.545 }, { lat: -12.0464, lon: -77.0428 })).toBeCloseTo(504, -1)
  })
})

describe('templates', () => {
  it('every template makes a valid question for every key at every difficulty', () => {
    const rand = seeded('templates')
    for (const t of TEMPLATES) {
      for (const d of DIFFICULTIES) {
        for (const key of t.keys(d)) {
          const q = t.make(key, d, rand)
          expect(q.category, t.id).toBe(t.category)
          checkQuestion(q)
        }
      }
    }
  })
  it('offers a large pool in every data-driven category', () => {
    for (const cat of CATEGORIES.filter((c) => c !== 'history')) {
      expect(isPlayable(cat), cat).toBe(true)
      for (const d of DIFFICULTIES) expect(poolSize(cat, d), `${cat}/${d}`).toBeGreaterThanOrEqual(40)
    }
  })
})

function checkQuestion(q: Question) {
  expect(q.title.length).toBeGreaterThan(0)
  // Every data-driven question names the countries it's about (for the atlas).
  if (q.category !== 'history') {
    expect(q.about?.length, q.id).toBeGreaterThan(0)
    for (const iso3 of q.about!) expect(countryByIso3(iso3), `${q.id} → ${iso3}`).toBeTruthy()
  }
  switch (q.type) {
    case 'pin':
      if (q.target.kind === 'country') expect(shapeOf(q.target.countryId)).toBeTruthy()
      break
    case 'text':
      expect(q.answers.length).toBeGreaterThan(0)
      // The canonical answer must be accepted.
      expect(isCorrect(q.answers[0], q.answers, q.decoys), q.id).toBe(true)
      break
    case 'choice':
      expect(q.options).toHaveLength(4)
      expect(new Set(q.options.map((o) => o.label)).size).toBe(4)
      expect(q.correct).toBeGreaterThanOrEqual(0)
      expect(q.correct).toBeLessThan(4)
      break
    case 'compare':
      expect(q.sides[0].name).not.toBe(q.sides[1].name)
      expect(q.sides[q.correct].value).toBeGreaterThanOrEqual(q.sides[1 - q.correct].value)
      break
    case 'estimate':
      // Magnitudes (log scale) must be positive; rates and percentages can be 0 (e.g. Qatar's forest cover).
      if (STATS[q.stat].scale === 'log') expect(q.actual).toBeGreaterThan(0)
      else expect(q.actual).toBeGreaterThanOrEqual(0)
      expect(evaluate(q, q.actual, 20).grade).toBe('PERFECT')
      break
  }
}

describe('deck', () => {
  it('does not repeat a question until the pool is exhausted', () => {
    const draw = createDeck({ category: 'capitals', difficulty: 'medium', rand: seeded(1) })
    const ids = Array.from({ length: 40 }, () => draw().id)
    expect(new Set(ids).size).toBe(40)
  })
  it('serves recently seen questions last', () => {
    const recent = COUNTRIES.filter((c) => c.tier === 'easy').slice(0, 30).map((c) => `flag-name:${c.iso3}`)
    const draw = createDeck({ category: 'flags', difficulty: 'easy', rand: seeded(2), recent })
    const drawn = Array.from({ length: 15 }, () => draw()).filter((q) => q.id.startsWith('flag-name:'))
    for (const q of drawn) expect(recent).not.toContain(q.id)
  })
  it('mixed bag spans several categories', () => {
    const draw = createDeck({ category: 'mixed', difficulty: 'easy', rand: seeded(3) })
    const cats = new Set(Array.from({ length: 60 }, () => draw().category))
    expect(cats.size).toBeGreaterThanOrEqual(Math.min(5, mixedCategories().length))
  })
})

describe('daily', () => {
  it('is the same for everyone on a day and different the next day', () => {
    const a = dailyQuestions('2026-12-01').map((q) => q.id)
    expect(dailyQuestions('2026-12-01').map((q) => q.id)).toEqual(a)
    expect(dailyQuestions('2026-12-02').map((q) => q.id)).not.toEqual(a)
  })
  it('has five rounds from five different categories', () => {
    const qs = dailyQuestions('2026-12-05')
    expect(qs).toHaveLength(5)
    expect(new Set(qs.map((q) => q.category)).size).toBe(5)
  })
  it('never includes unreviewed history', () => {
    if (!HISTORY_ITEMS.some((h) => h.status === 'approved')) expect(dailyCategories()).not.toContain('history')
  })
  it('numbers days from launch', () => {
    expect(dailyNumber('2026-12-01')).toBe(1)
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('history content', () => {
  it('every question has a source, three distinct wrong answers and a valid status', () => {
    for (const h of HISTORY_ITEMS) {
      expect(h.source.url, h.id).toMatch(/^https:\/\//)
      expect(new Set([h.answer, ...h.wrong]).size, h.id).toBe(4)
      expect(['draft', 'approved']).toContain(h.status)
    }
  })
})

describe('atlas', () => {
  const q = dailyQuestions('2026-12-03')[0]
  it('discovers the question\'s countries on a good answer, nothing on a miss', () => {
    const good = { pts: 900, grade: 'GREAT', costsLife: false, timedOut: false, summary: '' } as const
    const miss = { ...good, grade: 'MISS' } as const
    expect(discoveriesFrom(q, good)).toEqual(q.about)
    expect(discoveriesFrom(q, miss)).toEqual([])
  })
  it('tracks progress by region across every country', () => {
    const regions = regionProgress(new Set(['FRA', 'KEN']))
    expect(regions.reduce((n, r) => n + r.total, 0)).toBe(ATLAS_TOTAL)
    expect(regions.reduce((n, r) => n + r.found, 0)).toBe(2)
  })
  it('finds the country under a point', () => {
    expect(countryAt({ lat: 48.86, lon: 2.35 })).toBe(countryByIso3('FRA')!.numeric)
    expect(countryAt({ lat: -1.29, lon: 36.82 })).toBe(countryByIso3('KEN')!.numeric)
    expect(countryAt({ lat: 30, lon: -40 })).toBeNull() // mid-Atlantic
  })
})

describe('archive rules', () => {
  it('history joins the daily only from its start date', async () => {
    const { dailyCategories } = await import('../src/engine/daily')
    expect(dailyCategories('2026-12-02')).not.toContain('history')
    expect(dailyCategories('2026-12-03')).toContain('history')
  })
  it('archive plays never count toward streaks, but count toward the average', async () => {
    const { computeStats } = await import('../src/app/storage')
    const stats = computeStats(
      {
        '2026-12-01': { score: 1000 },
        '2026-12-02': { score: 3000, late: true },
        '2026-12-03': { score: 2000 },
      },
      '2026-12-03',
    )
    expect(stats.streak).toBe(1) // Dec 2 was played late, so the run from Dec 1 broke
    expect(stats.best).toBe(1)
    expect(stats.average).toBe(2000)
  })
})

describe('passport stamps', () => {
  it('awards stamps from lifetime facts', async () => {
    const { earnedStamps, EMPTY_COUNTERS, STAMPS } = await import('../src/engine/achievements')
    const none = { counters: EMPTY_COUNTERS, discovered: 0, regionsComplete: 0, dailiesPlayed: 0, bestStreak: 0, bestDailyScore: 0 }
    expect(earnedStamps(none)).toEqual([])
    const some = earnedStamps({ ...none, counters: { ...EMPTY_COUNTERS, rounds: 3, bullseyes: 1 }, discovered: 12, bestStreak: 3, dailiesPlayed: 3 })
    expect(some).toEqual(expect.arrayContaining(['first-steps', 'bullseye', 'explorer-10', 'streak-3', 'expedition']))
    expect(some).not.toContain('sharpshooter')
    expect(new Set(STAMPS.map((s) => s.id)).size).toBe(STAMPS.length)
  })
})

describe('countries added after launch', () => {
  it('only reach the daily from their start date, so past dailies never change', async () => {
    const { COUNTRY_SINCE, questionCountries, withQuestionEra } = await import('../src/engine/countries')
    const { dailyQuestions } = await import('../src/engine/daily')
    const since = COUNTRY_SINCE.PSE
    expect(withQuestionEra('2026-12-03', () => questionCountries().some((c) => c.iso3 === 'PSE'))).toBe(false)
    expect(withQuestionEra(since, () => questionCountries().some((c) => c.iso3 === 'PSE'))).toBe(true)
    // Outside a daily, free play sees every country.
    expect(questionCountries().some((c) => c.iso3 === 'PSE')).toBe(true)
    // Launch dailies, as first published.
    expect(dailyQuestions('2026-12-01').map((q) => q.id)).toEqual(['compare-gdp:VUT-COM', 'compare-area:BRA-ARE', 'capital-of:SDN', 'estimate-population:PER', 'flag-pick:GRC'])
    expect(dailyQuestions('2026-12-02').map((q) => q.id)).toEqual(['compare-gdp:AZE-SLV', 'flag-pick:THA', 'compare-over65:SYR-AZE', 'capital-of:LCA', 'compare-forest:KAZ-IDN'])
  })
  it('asks about Palestine like any other country (but no capital question: it is contested, as for Israel)', async () => {
    const { TEMPLATES } = await import('../src/engine/templates')
    const withPse = TEMPLATES.filter((t) => t.keys('hard').some((k) => k.split(/[-:]/).includes('PSE'))).map((t) => t.id)
    expect(withPse).toEqual(expect.arrayContaining(['flag-name', 'where-country']))
    expect(withPse).not.toContain('capital-of')
  })
})
