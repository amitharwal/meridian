import { COUNTRIES } from './countries'

// Passport stamps (achievements). Pure rules: given the player's lifetime numbers,
// which stamps are earned. To add a stamp, append to STAMPS — it appears in the
// passport automatically and is awarded the next time its test passes.

/** Lifetime tallies, updated as rounds are played (app/storage.ts). */
export interface Counters {
  rounds: number
  perfects: number
  /** Pins inside the target country or within 25 km of the point. */
  bullseyes: number
  flagsRight: number
  capitalsRight: number
  /** Numbers rounds graded GOOD or better. */
  numbersGood: number
  historyRight: number
  /** Most rounds survived in one free-play run. */
  bestRun: number
  /** Most countries in one Border Run. */
  borderBest: number
}
export const EMPTY_COUNTERS: Counters = {
  rounds: 0, perfects: 0, bullseyes: 0, flagsRight: 0, capitalsRight: 0, numbersGood: 0, historyRight: 0, bestRun: 0, borderBest: 0,
}

/** Everything the stamp rules can look at. */
export interface StampFacts {
  counters: Counters
  discovered: number
  /** World Bank regions with every country discovered. */
  regionsComplete: number
  dailiesPlayed: number
  bestStreak: number
  bestDailyScore: number
}

export interface Stamp {
  id: string
  name: string
  /** How to earn it (shown on locked stamps too). */
  how: string
  /** 8×8 pixel icon path. */
  icon: string
  color: string
  earned: (f: StampFacts) => boolean
}

const ICON = {
  star: 'M3 0h2v2h3v2H6v2h1v2H5V7H3v1H1V6h1V4H0V2h3z',
  target: 'M2 0h4v1h1v1h1v4H7v1H6v1H2V7H1V6H0V2h1V1h1zM3 2v1H2v2h1v1h2V5h1V3H5V2zM3 3h2v2H3z',
  flame: 'M3 0h1v1h1v1h1v2h1v3H6v1H2V7H1V4h1V3h1zM3 5v2h2V5H4V4z',
  globe: 'M2 0h4v1h1v1h1v4H7v1H6v1H2V7H1V6H0V2h1V1h1zM3 1v2H1v1h2v3h1V4h3V3H5V1z',
  trophy: 'M1 0h6v1h1v2H7v1H6v1H5v1h1v2H2V6h1V5H2V4H1V3H0V1h1z',
  flag: 'M1 0h1v8H1zM2 0h5v4H2z',
  capital: 'M3 0h2v1h1v1H2V1h1zM1 2h6v1H1zM1 3h1v3H1zM3 3h2v3H3zM6 3h1v3H6zM0 6h8v2H0z',
  chart: 'M0 7h8v1H0zM1 4h2v3H1zM4 2h2v5H4zM6 0h2v7H6z',
  scroll: 'M1 0h6v1h1v2H7v4h1v1H1V7H0V5h1V1h1zM2 2v1h4V2zM2 4v1h4V4z',
  heart: 'M1 1h2v1h2V1h2v1h1v2H7v1H6v1H5v1H3V6H2V5H1V4H0V2h1z',
  check: 'M6 1h2v2H7v1H6v1H5v1H4v1H2V6H1V5H0V3h2v1h1v1h1V4h1V3h1z',
}

export const STAMPS: Stamp[] = [
  { id: 'first-steps', name: 'First steps', how: 'Answer your first question', icon: ICON.check, color: '#5cf2c0', earned: (f) => f.counters.rounds >= 1 },
  { id: 'expedition', name: 'Expedition', how: 'Finish a daily expedition', icon: ICON.globe, color: '#3ed3c3', earned: (f) => f.dailiesPlayed >= 1 },
  { id: 'perfect', name: 'Perfect', how: 'Get a PERFECT grade', icon: ICON.star, color: '#ffd25e', earned: (f) => f.counters.perfects >= 1 },
  { id: 'perfectionist', name: 'Perfectionist', how: 'Get 25 PERFECT grades', icon: ICON.star, color: '#ff9f1c', earned: (f) => f.counters.perfects >= 25 },
  { id: 'bullseye', name: 'Bullseye', how: 'Drop a pin dead on target', icon: ICON.target, color: '#ff6b8a', earned: (f) => f.counters.bullseyes >= 1 },
  { id: 'sharpshooter', name: 'Sharpshooter', how: '10 bullseyes', icon: ICON.target, color: '#e8553e', earned: (f) => f.counters.bullseyes >= 10 },
  { id: 'streak-3', name: 'On a roll', how: 'Play 3 dailies in a row', icon: ICON.flame, color: '#ffb877', earned: (f) => f.bestStreak >= 3 },
  { id: 'streak-7', name: 'Week traveller', how: 'Play 7 dailies in a row', icon: ICON.flame, color: '#ff9f1c', earned: (f) => f.bestStreak >= 7 },
  { id: 'streak-30', name: 'Globetrotter', how: 'Play 30 dailies in a row', icon: ICON.flame, color: '#e8553e', earned: (f) => f.bestStreak >= 30 },
  { id: 'explorer-10', name: 'Explorer', how: 'Discover 10 countries', icon: ICON.globe, color: '#7cb46c', earned: (f) => f.discovered >= 10 },
  { id: 'explorer-50', name: 'Navigator', how: 'Discover 50 countries', icon: ICON.globe, color: '#4c9c63', earned: (f) => f.discovered >= 50 },
  { id: 'explorer-100', name: 'Cartographer', how: 'Discover 100 countries', icon: ICON.globe, color: '#2f8156', earned: (f) => f.discovered >= 100 },
  { id: 'explorer-all', name: 'World atlas', how: `Discover all ${COUNTRIES.length} countries`, icon: ICON.trophy, color: '#ffd25e', earned: (f) => f.discovered >= COUNTRIES.length },
  { id: 'region', name: 'Continental', how: 'Discover every country in a region', icon: ICON.trophy, color: '#b49cff', earned: (f) => f.regionsComplete >= 1 },
  { id: 'flags-25', name: 'Flag bearer', how: 'Name or pick 25 flags', icon: ICON.flag, color: '#c9a3ff', earned: (f) => f.counters.flagsRight >= 25 },
  { id: 'capitals-25', name: 'Capitalist', how: 'Get 25 capitals right', icon: ICON.capital, color: '#ff8fb1', earned: (f) => f.counters.capitalsRight >= 25 },
  { id: 'numbers-25', name: 'Statistician', how: '25 good number answers', icon: ICON.chart, color: '#7cc4e8', earned: (f) => f.counters.numbersGood >= 25 },
  { id: 'history-10', name: 'Historian', how: 'Get 10 history questions right', icon: ICON.scroll, color: '#e8dcc0', earned: (f) => f.counters.historyRight >= 10 },
  { id: 'survivor', name: 'Survivor', how: 'Last 15 rounds in one free-play run', icon: ICON.heart, color: '#ff6b8a', earned: (f) => f.counters.bestRun >= 15 },
  { id: 'border-10', name: 'Border hopper', how: '10 countries in one Border Run', icon: ICON.globe, color: '#5cf2c0', earned: (f) => f.counters.borderBest >= 10 },
  { id: 'border-25', name: 'Long way round', how: '25 countries in one Border Run', icon: ICON.flame, color: '#3ed3c3', earned: (f) => f.counters.borderBest >= 25 },
  { id: 'high-score', name: 'High flyer', how: 'Score 5,000+ in a daily', icon: ICON.trophy, color: '#ffd25e', earned: (f) => f.bestDailyScore >= 5000 },
]

/** Ids of every stamp the facts satisfy. */
export function earnedStamps(f: StampFacts): string[] {
  return STAMPS.filter((s) => s.earned(f)).map((s) => s.id)
}
