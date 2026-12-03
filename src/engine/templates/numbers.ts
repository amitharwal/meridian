// Number questions, generated for every statistic in STATS:
// higher-or-lower (compare) and guess-the-number (estimate).
import { flagUrl, questionCountries, type Country } from '../countries'
import { shuffle } from '../random'
import { STATS, STAT_KEYS, statOf } from '../stats'
import type { CompareSide, StatKey } from '../types'
import { countryTemplate, type Template } from './template'

function side(c: Country, key: StatKey): CompareSide {
  const s = statOf(c, key)!
  return {
    name: c.name,
    countryId: c.onMap ? c.numeric! : undefined,
    flag: c.flag ? flagUrl(c) : undefined,
    value: s.value,
    display: STATS[key].format(s.value),
    year: s.year,
  }
}

function gapBetween(key: StatKey, a: number, b: number): number {
  return STATS[key].scale === 'log' ? Math.max(a, b) / Math.min(a, b) : Math.abs(a - b)
}

export function compareTemplate(key: StatKey): Template {
  const info = STATS[key]
  return countryTemplate({
    id: `compare-${key}`,
    category: info.category,
    eligible: (c) => !!statOf(c, key),
    make: (a, d, rand, id) => {
      const va = statOf(a, key)!.value
      // Partners: anyone with the stat; on easy, stick to familiar countries.
      const partners = shuffle(
        questionCountries().filter((b) => b !== a && statOf(b, key) && (d !== 'easy' || b.tier !== 'hard')),
        rand,
      )
      const [lo, hi] = info.gaps[d]
      const gapOf = (b: Country) => gapBetween(key, va, statOf(b, key)!.value)
      // Ideal gap for the difficulty; otherwise the closest gap that still isn't a tie.
      const b =
        partners.find((p) => gapOf(p) >= lo && gapOf(p) < hi) ??
        partners.filter((p) => gapOf(p) >= (info.scale === 'log' ? 1.05 : lo / 2)).sort((x, y) => Math.abs(gapOf(x) - lo) - Math.abs(gapOf(y) - lo))[0] ??
        partners[0]
      const sides = shuffle([side(a, key), side(b, key)], rand) as [CompareSide, CompareSide]
      return {
        type: 'compare',
        id: `${id}-${b.iso3}`,
        category: info.category,
        difficulty: d,
        prompt: 'Higher or lower',
        title: info.compare,
        stat: key,
        sides,
        correct: sides[0].value >= sides[1].value ? 0 : 1,
        about: [a.iso3, b.iso3],
      }
    },
  })
}

export function estimateTemplate(key: StatKey): Template {
  const info = STATS[key]
  return countryTemplate({
    id: `estimate-${key}`,
    category: info.category,
    eligible: (c) => !!statOf(c, key),
    make: (c, d, _rand, id) => {
      const s = statOf(c, key)!
      return {
        type: 'estimate',
        id,
        category: info.category,
        difficulty: d,
        prompt: info.estimate,
        title: `${c.name}?`,
        stat: key,
        actual: s.value,
        display: info.format(s.value),
        year: s.year,
        flag: c.flag ? flagUrl(c) : undefined,
        countryId: c.onMap ? c.numeric! : undefined,
      }
    },
  })
}

export const NUMBER_TEMPLATES: Template[] = STAT_KEYS.flatMap((k) => [compareTemplate(k), estimateTemplate(k)])
