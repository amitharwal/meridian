/** Lowercase, strip accents, drop spaces/punctuation: "Brasília" → "brasilia", "Ulan Bator" → "ulanbator". */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]/g, '')
}

/** Edit distance counting insertions, deletions, substitutions and adjacent swaps. */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      }
    }
  }
  return d[a.length][b.length]
}

/** Typos allowed scale with answer length, so short names must be exact-ish. */
function allowedTypos(len: number): number {
  if (len <= 4) return 0
  if (len <= 7) return 1
  return 2
}

/**
 * Typo-tolerant answer check. `decoys` are other valid answers in the same
 * family (e.g. every other country name): a guess only counts if it is closer
 * to a correct answer than to any decoy, so "Austria" never passes for "Australia".
 */
export function isCorrect(input: string, answers: string[], decoys: string[] = []): boolean {
  const guess = normalize(input)
  if (!guess) return false
  const best = Math.min(...answers.map((a) => editDistance(guess, normalize(a))))
  const bestTarget = answers.map(normalize).find((a) => editDistance(guess, a) === best)!
  if (best > allowedTypos(bestTarget.length)) return false
  if (best === 0) return true
  return decoys.every((d) => editDistance(guess, normalize(d)) > best)
}

const MULTIPLIERS: Record<string, number> = {
  k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, mil: 1e6, million: 1e6, millions: 1e6,
  b: 1e9, bn: 1e9, billion: 1e9, billions: 1e9, t: 1e12, tn: 1e12, trillion: 1e12, trillions: 1e12,
}

/** Parse estimates like "212m", "1.2 billion", "$1.6T", "45,000", "3.5k". Null if unreadable. */
export function parseNumber(input: string): number | null {
  const m = input
    .trim()
    .toLowerCase()
    .replace(/[$€£,\s]+/g, (s) => (s.includes(' ') ? ' ' : ''))
    .match(/^(\d+(?:\.\d+)?)\s*([a-z]*)/)
  if (!m) return null
  const n = Number(m[1])
  const unit = m[2]
  if (!unit) return n
  const mult = MULTIPLIERS[unit] ?? (unit.startsWith('km') || unit.startsWith('year') || unit === 'y' ? 1 : undefined)
  return mult === undefined ? null : n * mult
}
