// Transfer codes: copy progress (atlas + daily history) to another browser/device
// without accounts. Pure functions — storage.ts applies them to localStorage.
//
// Format: "MRD1." + base64url(JSON) of a compact shape:
//   { d: { "2026-12-01": "FRADEUKEN" },          discovered ISO3 codes, grouped by date found
//     y: { "2026-12-01": [2095, "places:G,…"] } } finished dailies: score + category:grade
import type { Category, Grade } from '../engine/types'

export interface Progress {
  /** ISO3 → date first discovered. */
  discovered: Record<string, string>
  daily: Record<string, { score: number; rounds?: { category: Category; grade: Grade }[] }>
}

const PREFIX = 'MRD1.'
const GRADE_CODE: Record<Grade, string> = { PERFECT: 'P', GREAT: 'G', GOOD: 'O', MISS: 'M' }
const CODE_GRADE: Record<string, Grade> = { P: 'PERFECT', G: 'GREAT', O: 'GOOD', M: 'MISS' }
const DATE = /^\d{4}-\d{2}-\d{2}$/

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(code: string): string {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

export function encodeProgress(p: Progress): string {
  const d: Record<string, string> = {}
  for (const [iso3, date] of Object.entries(p.discovered)) d[date] = (d[date] ?? '') + iso3
  const y: Record<string, [number, string]> = {}
  for (const [date, rec] of Object.entries(p.daily)) {
    y[date] = [rec.score, (rec.rounds ?? []).map((r) => `${r.category}:${GRADE_CODE[r.grade]}`).join(',')]
  }
  return PREFIX + toBase64Url(JSON.stringify({ d, y }))
}

/** Throws a readable Error if the code is damaged or not a transfer code. */
export function decodeProgress(raw: string): Progress {
  const code = raw.replace(/\s+/g, '')
  if (!code.startsWith(PREFIX)) throw new Error('That doesn’t look like a transfer code.')
  let data: { d?: Record<string, string>; y?: Record<string, [number, string]> }
  try {
    data = JSON.parse(fromBase64Url(code.slice(PREFIX.length)))
  } catch {
    throw new Error('That code is incomplete or damaged — copy the whole thing and try again.')
  }
  const discovered: Progress['discovered'] = {}
  for (const [date, list] of Object.entries(data.d ?? {})) {
    if (!DATE.test(date) || typeof list !== 'string' || list.length % 3) throw new Error('That code is damaged.')
    for (let i = 0; i < list.length; i += 3) discovered[list.slice(i, i + 3)] = date
  }
  const daily: Progress['daily'] = {}
  for (const [date, entry] of Object.entries(data.y ?? {})) {
    if (!DATE.test(date) || !Array.isArray(entry) || typeof entry[0] !== 'number') throw new Error('That code is damaged.')
    const rounds = String(entry[1] ?? '')
      .split(',')
      .filter(Boolean)
      .map((part) => {
        const [category, g] = part.split(':')
        return { category: category as Category, grade: CODE_GRADE[g] ?? 'MISS' }
      })
    daily[date] = { score: entry[0], ...(rounds.length ? { rounds } : {}) }
  }
  return { discovered, daily }
}

/** Combine two progress records without losing anything: earliest discovery date wins; existing dailies are kept. */
export function mergeProgress(mine: Progress, theirs: Progress): { merged: Progress; addedCountries: number; addedDailies: number } {
  const discovered = { ...mine.discovered }
  let addedCountries = 0
  for (const [iso3, date] of Object.entries(theirs.discovered)) {
    if (!discovered[iso3]) addedCountries++
    if (!discovered[iso3] || date < discovered[iso3]) discovered[iso3] = date
  }
  const daily = { ...mine.daily }
  let addedDailies = 0
  for (const [date, rec] of Object.entries(theirs.daily)) {
    if (!daily[date]) {
      daily[date] = rec
      addedDailies++
    }
  }
  return { merged: { discovered, daily }, addedCountries, addedDailies }
}
