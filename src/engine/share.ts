// Spoiler-free share text, Wordle-style:
//   GeoTrivia #1 · 3,940 pts
//   📍🟩 🏳️🟩 👥🟨 🏙️🟥 📈🟩
//   amitharwal.github.io/geotrivia
import type { Category, Grade } from './types'

export const CATEGORY_EMOJI: Record<Category | 'mixed', string> = {
  places: '📍',
  capitals: '🏙️',
  flags: '🏳️',
  people: '👥',
  economy: '📈',
  land: '⛰️',
  history: '📜',
  mixed: '🎲',
}

const SQUARE: Record<Grade, string> = { PERFECT: '🟩', GREAT: '🟩', GOOD: '🟨', MISS: '🟥' }

export function shareText(heading: string, rounds: { category: Category; grade: Grade }[], url: string): string {
  const cells = rounds.map((r) => `${CATEGORY_EMOJI[r.category]}${SQUARE[r.grade]}`)
  const lines: string[] = []
  for (let i = 0; i < cells.length; i += 5) lines.push(cells.slice(i, i + 5).join(' '))
  return [heading, ...lines, url].join('\n')
}
