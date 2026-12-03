/** A source of random numbers in [0, 1). Pass a seeded one for reproducible results (the daily). */
export type Rand = () => number

/** FNV-1a string hash → 32-bit seed. */
export function hashString(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Small, fast deterministic PRNG. */
export function seeded(seed: number | string): Rand {
  let a = typeof seed === 'string' ? hashString(seed) : seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function pick<T>(items: readonly T[], rand: Rand): T {
  if (!items.length) throw new Error('pick() from an empty list')
  return items[Math.floor(rand() * items.length)]
}

export function shuffle<T>(items: readonly T[], rand: Rand): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Up to `n` distinct items. */
export function sample<T>(items: readonly T[], n: number, rand: Rand): T[] {
  return shuffle(items, rand).slice(0, n)
}

/** Pick by relative weight. */
export function weighted<T>(items: readonly T[], weight: (item: T) => number, rand: Rand): T {
  const total = items.reduce((s, it) => s + weight(it), 0)
  let r = rand() * total
  for (const it of items) {
    r -= weight(it)
    if (r < 0) return it
  }
  return items[items.length - 1]
}
