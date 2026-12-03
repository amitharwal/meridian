// Map questions: find capitals and countries on the map, and land borders.
import { countryByIso3, questionCountries } from '../countries'
import { sample, shuffle } from '../random'
import { statOf } from '../stats'
import type { Difficulty } from '../types'
import { countryTemplate } from './template'

/** "Where is <country>?" — tiny countries are too fiddly to click on easier levels. */
const MIN_AREA_KM2: Record<Difficulty, number> = { easy: 60_000, medium: 8_000, hard: 0 }

export const whereCapital = countryTemplate({
  id: 'where-capital',
  category: 'places',
  weight: 2,
  eligible: (c) => !!c.capital,
  make: (c, d, _rand, id) => ({
    type: 'pin',
    id,
    category: 'places',
    difficulty: d,
    prompt: 'Where is',
    title: `${c.capital!.answers[0]}?`,
    hint: `Capital of ${c.name}`,
    target: { kind: 'point', at: { lat: c.capital!.lat, lon: c.capital!.lon } },
    answerLabel: `${c.capital!.answers[0]}, ${c.name}`,
  }),
})

export const whereCountry = countryTemplate({
  id: 'where-country',
  category: 'places',
  weight: 2,
  eligible: (c, d) => c.onMap && (statOf(c, 'area')?.value ?? 0) >= MIN_AREA_KM2[d],
  make: (c, d, _rand, id) => ({
    type: 'pin',
    id,
    category: 'places',
    difficulty: d,
    prompt: 'Where is',
    title: `${c.name}?`,
    hint: 'Drop the pin anywhere inside it',
    target: { kind: 'country', countryId: c.numeric! },
    answerLabel: c.name,
  }),
})

/** Neighbours that are in the current question pool (so a past daily never gains a new answer). */
const unNeighbors = (iso3s: string[]) => {
  const pool = new Set(questionCountries().map((c) => c.iso3))
  return iso3s.filter((n) => pool.has(n)).map(countryByIso3).filter((n) => n?.onMap) as NonNullable<ReturnType<typeof countryByIso3>>[]
}

export const neighbor = countryTemplate({
  id: 'neighbor',
  category: 'places',
  weight: 1,
  eligible: (c) => c.onMap && unNeighbors(c.neighbors).length > 0,
  make: (c, d, rand, id) => {
    const borders = unNeighbors(c.neighbors)
    // Prefer a same-region neighbour (France → Spain rather than Brazil via French Guiana).
    const local = borders.filter((n) => n.region === c.region)
    const answer = shuffle(local.length ? local : borders, rand)[0]
    const notBordering = questionCountries().filter((o) => o !== c && o.onMap && !c.neighbors.includes(o.iso3))
    const nearby = notBordering.filter((o) => o.region === c.region)
    const wrong = sample(nearby.length >= 3 ? nearby : notBordering, 3, rand)
    const options = shuffle([answer, ...wrong], rand)
    return {
      type: 'choice',
      id,
      category: 'places',
      difficulty: d,
      prompt: 'Which country borders',
      title: `${c.name}?`,
      options: options.map((o) => ({ label: o.name })),
      correct: options.indexOf(answer),
      about: [c.iso3, answer.iso3],
      countryId: c.numeric!,
      highlight: 'before',
      reveal: `${answer.name} borders ${c.name}`,
    }
  },
})
