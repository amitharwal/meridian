// Core game types. The engine (src/engine) is pure logic — no DOM — so it can
// be unit-tested and reused. The UI (src/ui) renders these types.

export type Difficulty = 'easy' | 'medium' | 'hard'
export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard']

/** Question categories (one home-screen tile each, plus "mixed"). */
export type Category = 'places' | 'capitals' | 'flags' | 'people' | 'economy' | 'land' | 'history'
export const CATEGORIES: Category[] = ['places', 'capitals', 'flags', 'people', 'economy', 'land', 'history']
export type CategoryChoice = Category | 'mixed'

export type LatLon = { lat: number; lon: number }

export type StatKey =
  | 'population'
  | 'gdp'
  | 'gdpPerCapita'
  | 'area'
  | 'lifeExpectancy'
  | 'fertility'
  | 'urban'
  | 'forest'
  | 'internet'
  | 'density'
  | 'over65'

interface BaseQuestion {
  /** Stable id, `<template>:<key>` — used to avoid repeats. */
  id: string
  category: Category
  difficulty: Difficulty
  /** ISO3 codes of the countries this question is about — a good answer discovers them in the player's atlas. */
  about?: string[]
}

/** Drop a pin. The target is either a point (a city) or a whole country (anywhere inside counts). */
export interface PinQuestion extends BaseQuestion {
  type: 'pin'
  prompt: string
  title: string
  hint?: string
  target: { kind: 'point'; at: LatLon } | { kind: 'country'; countryId: string }
  /** Shown on reveal, e.g. "Nairobi, Kenya". */
  answerLabel: string
}

/** Type the answer, e.g. "What is the capital of Mongolia?". */
export interface TextQuestion extends BaseQuestion {
  type: 'text'
  prompt: string
  title: string
  /** Picture to show (e.g. a flag). */
  image?: string
  inputLabel: string
  /** Accepted answers; the first is the canonical spelling. */
  answers: string[]
  /** Other valid answers of the same kind, so "Austria" doesn't pass for "Australia". */
  decoys: string[]
  /** Country to highlight, before answering or only on reveal (when it would give the answer away). */
  countryId?: string
  highlight?: 'before' | 'reveal'
  /** Where to drop a pin on reveal (e.g. the capital city). */
  answerPoint?: LatLon
  reveal: string
}

/** Pick one of several options (pictures, e.g. flags, or text, e.g. history). */
export interface ChoiceQuestion extends BaseQuestion {
  type: 'choice'
  prompt: string
  title: string
  /** For text options the full question is shown on a card; `title` is a short topic. */
  question?: string
  options: { label: string; image?: string }[]
  /** Hide labels until the reveal (picture options). */
  hideLabels?: boolean
  correct: number
  countryId?: string
  highlight?: 'before' | 'reveal'
  reveal: string
  source?: { name: string; url: string }
  draft?: boolean
}

/** Higher or lower: which of two countries has more of a statistic? */
export interface CompareQuestion extends BaseQuestion {
  type: 'compare'
  prompt: string
  title: string
  stat: StatKey
  sides: [CompareSide, CompareSide]
  correct: 0 | 1
}
export interface CompareSide {
  name: string
  countryId?: string
  flag?: string
  value: number
  display: string
  year: number
}

/** Guess a number, scored by how close the estimate is. */
export interface EstimateQuestion extends BaseQuestion {
  type: 'estimate'
  prompt: string
  title: string
  stat: StatKey
  actual: number
  display: string
  year: number
  flag?: string
  countryId?: string
}

export type Question = PinQuestion | TextQuestion | ChoiceQuestion | CompareQuestion | EstimateQuestion
export type QuestionType = Question['type']

/** What the player submitted for each question type (null = ran out of time). */
export type Response = LatLon | string | number | null

export type Grade = 'PERFECT' | 'GREAT' | 'GOOD' | 'MISS'

/** The scored result of one round (see engine/evaluate.ts). */
export interface Outcome {
  pts: number
  grade: Grade
  /** Free play: does this round cost a life? */
  costsLife: boolean
  timedOut: boolean
  /** Right/wrong questions. */
  correct?: boolean
  /** Pin questions: distance in km (0 = inside the target country), and the closest target point. */
  km?: number
  nearest?: LatLon
  /** Estimates: ratio between guess and truth (log stats) or absolute difference (linear stats). */
  off?: number
  /** Short outcome for the results table, e.g. "312 KM", "RIGHT", "1.4× OFF". */
  summary: string
}
