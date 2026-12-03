import { describe, expect, it } from 'vitest'
import { decodeProgress, encodeProgress, mergeProgress, type Progress } from '../src/app/transfer'

const sample: Progress = {
  discovered: { FRA: '2026-12-01', KEN: '2026-12-01', BRA: '2026-12-02' },
  daily: {
    '2026-12-01': { score: 2095, rounds: [{ category: 'places', grade: 'GREAT' }, { category: 'flags', grade: 'MISS' }] },
    '2026-12-02': { score: 4100 },
  },
}

describe('transfer codes', () => {
  it('round-trips progress', () => {
    const code = encodeProgress(sample)
    expect(code.startsWith('MRD1.')).toBe(true)
    expect(decodeProgress(code)).toEqual(sample)
  })
  it('tolerates whitespace and line breaks from copy/paste', () => {
    const code = encodeProgress(sample)
    expect(decodeProgress(`  ${code.slice(0, 20)}\n${code.slice(20)}  `)).toEqual(sample)
  })
  it('rejects junk with a readable message', () => {
    expect(() => decodeProgress('hello')).toThrow(/transfer code/)
    expect(() => decodeProgress('MRD1.%%%')).toThrow(/damaged/)
  })
  it('merges without losing anything', () => {
    const mine: Progress = { discovered: { FRA: '2026-12-03', PER: '2026-12-03' }, daily: { '2026-12-03': { score: 10 } } }
    const { merged, addedCountries, addedDailies } = mergeProgress(mine, sample)
    expect(Object.keys(merged.discovered).sort()).toEqual(['BRA', 'FRA', 'KEN', 'PER'])
    expect(merged.discovered.FRA).toBe('2026-12-01') // earliest date wins
    expect(addedCountries).toBe(2)
    expect(addedDailies).toBe(2)
    expect(merged.daily['2026-12-03'].score).toBe(10)
  })
})
