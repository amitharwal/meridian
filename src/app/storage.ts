// Everything persisted in the player's browser (localStorage). Never required — the
// game works without it (private mode etc.), it just won't remember progress.
import { COUNTRIES } from '../engine/countries'
import { addDays } from '../engine/daily'
import { EMPTY_COUNTERS, type Counters } from '../engine/achievements'
import type { Category, Difficulty, Grade } from '../engine/types'
import { decodeProgress, encodeProgress, mergeProgress } from './transfer'

/** A finished daily, kept so the homepage can show (and re-share) the result. */
export interface DailyRecord {
  score: number
  rounds?: { category: Category; grade: Grade }[]
  /** Played later from the archive — doesn't count toward streaks. */
  late?: boolean
}

/** Player-chosen settings (see ui/settings.ts). */
export interface Settings {
  /** Sound volume 0–1 (separate from mute). */
  volume: number
  /** CRT scanlines on the title screen. */
  crt: boolean
  /** 'auto' follows the device's reduced-motion setting. */
  motion: 'auto' | 'reduce' | 'full'
  /** Grade colours that don't rely on red/green. */
  colorblind: boolean
  /** Title-screen sky: follow the local time, or pin a time of day. */
  sky: 'auto' | 'dawn' | 'day' | 'dusk' | 'night'
}
export const DEFAULT_SETTINGS: Settings = { volume: 0.8, crt: true, motion: 'auto', colorblind: false, sky: 'auto' }

interface SaveData {
  v: 1
  /** Completed dailies by date key. */
  daily: Record<string, DailyRecord>
  /** The player's atlas: ISO3 → date first discovered (YYYY-MM-DD). */
  discovered: Record<string, string>
  difficulty: Difficulty
  /** Sound effects off. */
  muted: boolean
  /** Recently asked question keys (`template:key`), newest last — so free play avoids repeats across sessions. */
  recent: string[]
  settings: Settings
  /** Lifetime tallies used by passport stamps. */
  counters: Counters
  /** Passport stamps earned: id → date. */
  stamps: Record<string, string>
  /** Best Border Run per difficulty. */
  borderBest: Partial<Record<Difficulty, BorderBest>>
}

export interface BorderBest {
  score: number
  countries: number
}

/** Kept from the game's working title (GeoTrivia) — renaming it would wipe everyone's saved progress. */
const KEY = 'geotrivia:v1'
const EMPTY: SaveData = {
  v: 1, daily: {}, discovered: {}, difficulty: 'medium', muted: false, recent: [],
  settings: DEFAULT_SETTINGS, counters: EMPTY_COUNTERS, stamps: {}, borderBest: {},
}
const MAX_RECENT = 400

function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return structuredClone(EMPTY)
    const data = JSON.parse(raw) as Partial<SaveData>
    const base = structuredClone(EMPTY)
    // Nested objects merge field by field, so new settings/counters get their defaults.
    return {
      ...base,
      ...data,
      settings: { ...base.settings, ...data.settings },
      counters: { ...base.counters, ...data.counters },
      v: 1,
    }
  } catch {
    return structuredClone(EMPTY)
  }
}

function save(data: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data))
  } catch {
    // Private mode / storage blocked: progress just won't persist.
  }
}

export function getDifficulty(): Difficulty {
  return load().difficulty
}

export function setDifficulty(d: Difficulty) {
  const data = load()
  data.difficulty = d
  save(data)
}

export function getMuted(): boolean {
  return load().muted
}

export function setMuted(muted: boolean) {
  const data = load()
  data.muted = muted
  save(data)
}

export function getSettings(): Settings {
  return load().settings
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const data = load()
  data.settings = { ...data.settings, ...patch }
  save(data)
  return data.settings
}

export function getCounters(): Counters {
  return load().counters
}

/** Add to lifetime tallies; `max` fields keep the highest value seen. */
export function bumpCounters(add: Partial<Counters>, max: Partial<Counters> = {}): Counters {
  const data = load()
  const c = { ...data.counters }
  for (const [k, v] of Object.entries(add) as [keyof Counters, number][]) c[k] += v
  for (const [k, v] of Object.entries(max) as [keyof Counters, number][]) c[k] = Math.max(c[k], v)
  data.counters = c
  save(data)
  return c
}

export function getStamps(): Record<string, string> {
  return load().stamps
}

/** Record newly earned stamps; returns the ids that are new. */
export function awardStamps(ids: string[], dateKey: string): string[] {
  const data = load()
  const fresh = ids.filter((id) => !data.stamps[id])
  for (const id of fresh) data.stamps[id] = dateKey
  if (fresh.length) save(data)
  return fresh
}

export function getBorderBest(d: Difficulty): BorderBest | undefined {
  return load().borderBest[d]
}

/** Keep the better Border Run (by score) for a difficulty; true if this one is a new best. */
export function recordBorderRun(d: Difficulty, run: BorderBest): boolean {
  const data = load()
  const prev = data.borderBest[d]
  const better = !prev || run.score > prev.score
  if (better) data.borderBest[d] = run
  save(data)
  return better
}

export function getRecent(): string[] {
  return load().recent
}

export function addRecent(key: string) {
  const data = load()
  data.recent = [...data.recent.filter((k) => k !== key), key].slice(-MAX_RECENT)
  save(data)
}

export function getDaily(key: string): DailyRecord | undefined {
  return load().daily[key]
}

export function getAllDailies(): Record<string, DailyRecord> {
  return load().daily
}

export function recordDaily(key: string, record: DailyRecord) {
  const data = load()
  if (!data.daily[key]) data.daily[key] = record
  save(data)
}

export function getDiscovered(): Record<string, string> {
  return load().discovered
}

/** Map shape ids (ISO numeric) of the discovered countries. */
export function discoveredNumerics(): Set<string> {
  const found = load().discovered
  return new Set(COUNTRIES.filter((c) => found[c.iso3] && c.numeric).map((c) => c.numeric!))
}

/** Add countries to the atlas; returns the ones that are new. */
export function discover(iso3s: string[], dateKey: string): string[] {
  const data = load()
  const fresh = [...new Set(iso3s)].filter((c) => !data.discovered[c])
  for (const c of fresh) data.discovered[c] = dateKey
  if (fresh.length) save(data)
  return fresh
}

/** A transfer code holding this browser's atlas and daily history. */
export function exportProgress(): string {
  const { discovered, daily } = load()
  return encodeProgress({ discovered, daily })
}

/** Merge progress from a transfer code into this browser. Throws a readable Error for bad codes. */
export function importProgress(code: string): { addedCountries: number; addedDailies: number } {
  const data = load()
  const { merged, addedCountries, addedDailies } = mergeProgress({ discovered: data.discovered, daily: data.daily }, decodeProgress(code))
  data.discovered = merged.discovered
  data.daily = merged.daily
  save(data)
  return { addedCountries, addedDailies }
}

export interface Stats {
  streak: number
  best: number
  average: number | null
}

export function getStats(todayKey: string): Stats {
  return computeStats(load().daily, todayKey)
}

/** Streaks only count dailies played on their own day; the average includes archive plays. */
export function computeStats(daily: Record<string, DailyRecord>, todayKey: string): Stats {
  const all = Object.keys(daily).sort()
  const onTime = Object.fromEntries(Object.entries(daily).filter(([, r]) => !r.late))
  const keys = Object.keys(onTime).sort()

  // Current streak: today counts if played; otherwise the streak survives until tonight.
  let streak = 0
  let cursor = onTime[todayKey] ? todayKey : addDays(todayKey, -1)
  while (onTime[cursor]) {
    streak++
    cursor = addDays(cursor, -1)
  }

  let best = 0
  let run = 0
  let prev: string | null = null
  for (const k of keys) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1
    best = Math.max(best, run)
    prev = k
  }

  const average = all.length ? Math.round(all.reduce((s, k) => s + daily[k].score, 0) / all.length) : null
  return { streak, best, average }
}
