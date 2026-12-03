// Scores a player's response to any question. Pure function — the UI decides how to show it.
import { isCorrect } from './answers'
import { distanceKm, distanceToCountry } from './geo'
import {
  ESTIMATE_LIFE_THRESHOLD,
  LIFE_THRESHOLD_KM,
  correctPoints,
  estimateBase,
  gradeFromBase,
  gradeFromCorrect,
  pinBase,
  withSpeedBonus,
} from './scoring'
import { STATS } from './stats'
import type { LatLon, Outcome, Question, Response } from './types'

const fmtKm = (km: number) => (km < 10 ? `${km.toFixed(1)} KM` : `${Math.round(km).toLocaleString('en-US')} KM`)

const TIMEOUT: Outcome = { pts: 0, grade: 'MISS', costsLife: true, timedOut: true, summary: 'TIME' }

export function evaluate(q: Question, response: Response, secondsLeft: number): Outcome {
  if (response === null) return { ...TIMEOUT, correct: q.type === 'pin' || q.type === 'estimate' ? undefined : false }

  switch (q.type) {
    case 'pin': {
      const guess = response as LatLon
      const { km, nearest } =
        q.target.kind === 'point'
          ? { km: distanceKm(guess, q.target.at), nearest: q.target.at }
          : distanceToCountry(guess, q.target.countryId)
      const base = pinBase(km)
      return {
        pts: withSpeedBonus(base, secondsLeft),
        grade: gradeFromBase(base),
        costsLife: km > LIFE_THRESHOLD_KM,
        timedOut: false,
        km,
        nearest,
        summary: km === 0 ? 'INSIDE' : fmtKm(km),
      }
    }
    case 'text': {
      const correct = isCorrect(response as string, q.answers, q.decoys)
      return rightWrong(correct, secondsLeft)
    }
    case 'choice':
    case 'compare': {
      const correct = response === q.correct
      return rightWrong(correct, secondsLeft)
    }
    case 'estimate': {
      const info = STATS[q.stat]
      const guess = response as number
      const base = estimateBase(guess, q.actual, info.scale, info.tolerance)
      const off = info.scale === 'log' ? Math.max(guess, q.actual) / Math.min(guess, q.actual) : Math.abs(guess - q.actual)
      return {
        pts: withSpeedBonus(base, secondsLeft),
        grade: gradeFromBase(base),
        costsLife: base < ESTIMATE_LIFE_THRESHOLD,
        timedOut: false,
        off,
        summary: info.scale === 'log' ? `${off.toFixed(1)}× OFF` : `${off.toFixed(1)} OFF`,
      }
    }
  }
}

function rightWrong(correct: boolean, secondsLeft: number): Outcome {
  return {
    pts: correctPoints(correct, secondsLeft),
    grade: gradeFromCorrect(correct, secondsLeft),
    costsLife: !correct,
    timedOut: false,
    correct,
    summary: correct ? 'RIGHT' : 'MISS',
  }
}
