// Flag questions: name the country from its flag, or pick the right flag.
import { ALL_COUNTRY_NAMES, flagUrl, questionCountries } from '../countries'
import { sample, shuffle } from '../random'
import { countryTemplate } from './template'

export const flagName = countryTemplate({
  id: 'flag-name',
  category: 'flags',
  eligible: (c) => c.flag,
  make: (c, d, _rand, id) => ({
    type: 'text',
    id,
    category: 'flags',
    difficulty: d,
    prompt: 'Which country has',
    title: 'this flag?',
    image: flagUrl(c),
    inputLabel: 'COUNTRY',
    answers: c.names,
    decoys: ALL_COUNTRY_NAMES.filter((n) => !c.names.includes(n)),
    countryId: c.onMap ? c.numeric! : undefined,
    highlight: 'reveal',
    reveal: `That's the flag of ${c.name}`,
  }),
})

export const flagPick = countryTemplate({
  id: 'flag-pick',
  category: 'flags',
  eligible: (c) => c.flag && c.onMap,
  make: (c, d, rand, id) => {
    const pool = questionCountries().filter((o) => o !== c && o.flag)
    // Same-region flags look and feel closer, so it isn't trivially easy.
    const sameRegion = pool.filter((o) => o.region === c.region)
    const wrong = sample(sameRegion.length >= 3 ? sameRegion : pool, 3, rand)
    const options = shuffle([c, ...wrong], rand)
    return {
      type: 'choice',
      id,
      category: 'flags',
      difficulty: d,
      prompt: 'Which is the flag of',
      title: `${c.name}?`,
      options: options.map((o) => ({ label: o.name, image: flagUrl(o) })),
      hideLabels: true,
      correct: options.indexOf(c),
      countryId: c.numeric!,
      highlight: 'before',
      reveal: `That's the flag of ${c.name}`,
    }
  },
})
