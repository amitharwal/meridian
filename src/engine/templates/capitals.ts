// Capital city questions, both directions.
import { ALL_CAPITALS, ALL_COUNTRY_NAMES } from '../countries'
import { countryTemplate } from './template'

export const capitalOf = countryTemplate({
  id: 'capital-of',
  category: 'capitals',
  weight: 2,
  eligible: (c) => !!c.capital && c.onMap,
  make: (c, d, _rand, id) => {
    const cap = c.capital!
    return {
      type: 'text',
      id,
      category: 'capitals',
      difficulty: d,
      prompt: 'What is the capital of',
      title: `${c.name}?`,
      inputLabel: 'CAPITAL',
      answers: cap.answers,
      decoys: ALL_CAPITALS.filter((a) => !cap.answers.includes(a)),
      countryId: c.numeric!,
      highlight: 'before',
      answerPoint: { lat: cap.lat, lon: cap.lon },
      reveal: `The capital of ${c.name} is ${cap.answers[0]}`,
    }
  },
})

export const countryOfCapital = countryTemplate({
  id: 'country-of-capital',
  category: 'capitals',
  weight: 1,
  // Skip capitals that share the country's name (Singapore, Kuwait…) — no puzzle there.
  eligible: (c) => !!c.capital && c.onMap && !c.names.some((n) => c.capital!.answers[0].toLowerCase().startsWith(n.toLowerCase())),
  make: (c, d, _rand, id) => {
    const cap = c.capital!
    return {
      type: 'text',
      id,
      category: 'capitals',
      difficulty: d,
      prompt: `${cap.answers[0]} is the capital of`,
      title: 'which country?',
      inputLabel: 'COUNTRY',
      answers: c.names,
      decoys: ALL_COUNTRY_NAMES.filter((n) => !c.names.includes(n)),
      countryId: c.numeric!,
      highlight: 'reveal',
      answerPoint: { lat: cap.lat, lon: cap.lon },
      reveal: `${cap.answers[0]} is the capital of ${c.name}`,
    }
  },
})
