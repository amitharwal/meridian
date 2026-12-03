// Every scoring/timing number lives here ("Balanced" preset, chosen 2026-12-01).
import type { Grade } from './types'

export const ROUND_SECONDS = 20
export const DAILY_ROUNDS = 5
export const MAX_LIVES = 3
/** Answering instantly multiplies points by (1 + SPEED_BONUS). */
export const SPEED_BONUS = 0.2
const MAX_POINTS = 1000

/** Pins: full points within this distance, then exponential falloff. */
const PERFECT_KM = 25
const DECAY_KM = 750
/** Free play: a pin farther than this costs a life. */
export const LIFE_THRESHOLD_KM = 1500
/** Free play: an estimate scoring under this (before the speed bonus) costs a life — roughly 3× off. */
export const ESTIMATE_LIFE_THRESHOLD = 500

/** Pin points before the speed bonus: 1000 within 25 km, ~680 at 300 km, ~140 at 1,500 km. */
export function pinBase(km: number): number {
  if (km <= PERFECT_KM) return MAX_POINTS
  return Math.round(MAX_POINTS * Math.exp(-(km - PERFECT_KM) / DECAY_KM))
}

/**
 * Estimate points before the speed bonus: 1000 if exact, falling to 0 at
 * 10× off (log stats) or `tolerance` away (linear stats).
 */
export function estimateBase(guess: number, actual: number, scale: 'log' | 'linear', tolerance = 1): number {
  if (!(guess > 0) && scale === 'log') return 0
  const err = scale === 'log' ? Math.abs(Math.log10(guess / actual)) : Math.abs(guess - actual) / tolerance
  return Math.round(MAX_POINTS * Math.max(0, 1 - err))
}

export function withSpeedBonus(base: number, secondsLeft: number): number {
  return Math.round(base * (1 + SPEED_BONUS * Math.max(0, Math.min(1, secondsLeft / ROUND_SECONDS))))
}

export const correctPoints = (correct: boolean, secondsLeft: number) => (correct ? withSpeedBonus(MAX_POINTS, secondsLeft) : 0)

/** Grade from closeness points (0–1000, before the speed bonus). */
export function gradeFromBase(base: number): Grade {
  if (base >= 950) return 'PERFECT'
  if (base >= 700) return 'GREAT'
  if (base >= 400) return 'GOOD'
  return 'MISS'
}

/** Right/wrong questions: fast correct answers are PERFECT, slower ones GREAT. */
export function gradeFromCorrect(correct: boolean, secondsLeft: number): Grade {
  if (!correct) return 'MISS'
  return secondsLeft >= 10 ? 'PERFECT' : 'GREAT'
}

/** Title earned on the results postcard, from the average score per round. */
export function titleFor(score: number, rounds: number): string {
  const avg = rounds ? score / rounds : 0
  if (avg >= 1050) return 'WORLD SAGE'
  if (avg >= 850) return 'GLOBETROTTER'
  if (avg >= 650) return 'NAVIGATOR'
  if (avg >= 450) return 'EXPLORER'
  if (avg >= 250) return 'WANDERER'
  return 'DAYDREAMER'
}
