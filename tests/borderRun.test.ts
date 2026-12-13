import { describe, expect, it } from 'vitest'
import { COUNTRIES } from '../src/engine/countries'
import { advance, borderRunShare, isSeaLink, landNeighborsOf, createRun, flagEmoji, judge, matchCountry, neighborsOf, networkComplete, startCandidates, type Run } from '../src/engine/borderRun'
import { DIFFICULTIES } from '../src/engine/types'
import { seeded } from '../src/engine/random'

const run = (stops: string[], current = stops[stops.length - 1]): Run => ({ difficulty: 'medium', stops, current, score: 0 })

describe('border run', () => {
  it('has plenty of starting countries at every difficulty', () => {
    for (const d of DIFFICULTIES) expect(startCandidates(d).length, d).toBeGreaterThanOrEqual(8)
    const r = createRun('easy', seeded('t'))
    expect(neighborsOf(r.current).length).toBeGreaterThanOrEqual(3)
  })
  it('only counts countries in the game as neighbours (territories are skipped)', () => {
    expect(neighborsOf('CHN')).not.toContain('HKG')
    expect(neighborsOf('ISR')).toContain('PSE')
    expect(neighborsOf('PSE')).toEqual(expect.arrayContaining(['ISR', 'EGY', 'JOR']))
    expect(neighborsOf('FRA')).toEqual(expect.arrayContaining(['DEU', 'ESP', 'BRA']))
  })
  it('matches typed names typo-tolerantly but never confuses similar countries', () => {
    expect(matchCountry('czech republic')?.iso3).toBe('CZE')
    expect(matchCountry('Slovakia')?.iso3).toBe('SVK')
    expect(matchCountry('Austria')?.iso3).toBe('AUT')
    expect(matchCountry('Australia')?.iso3).toBe('AUS')
    expect(matchCountry('Germny')?.iso3).toBe('DEU')
    expect(matchCountry('Atlantis')).toBeNull()
    expect(matchCountry('Palestine')?.iso3).toBe('PSE')
    expect(matchCountry('State of Palestine')?.iso3).toBe('PSE')
  })
  it('accepts Palestine as a neighbour of Israel', () => {
    expect(judge(run(['EGY', 'ISR']), 'Palestine')).toMatchObject({ kind: 'hop', from: 'ISR' })
  })
  it('judges hops, branches, repeats and misses', () => {
    const r = run(['FRA', 'DEU', 'POL', 'CZE', 'AUT'])
    expect(judge(r, 'Slovakia')).toMatchObject({ kind: 'hop', from: 'AUT', seconds: 3 })
    expect(judge(r, 'Belgium')).toMatchObject({ kind: 'branch', from: 'DEU', seconds: 1 })
    expect(judge(r, 'Germany')).toMatchObject({ kind: 'used' })
    expect(judge(r, 'Japan')).toMatchObject({ kind: 'far' })
    expect(judge(r, 'qwerty')).toEqual({ kind: 'unknown' })
  })
  it('branches score half and move you to the new country', () => {
    const r = run(['FRA', 'DEU'])
    const hop = judge(r, 'Poland')
    const branch = judge(r, 'Spain')
    if (hop.kind !== 'hop' || branch.kind !== 'branch') throw new Error('unexpected')
    expect(branch.pts).toBeLessThan(hop.pts)
    const next = advance(r, branch)
    expect(next.current).toBe('ESP')
    expect(next.stops).toEqual(['FRA', 'DEU', 'ESP'])
    expect(next.score).toBe(branch.pts)
  })
  it('knows when the network is exhausted (with sea crossings, that is the whole world)', () => {
    expect(networkComplete(run(['FRA']))).toBe(false)
    expect(networkComplete(run(['HTI', 'DOM']))).toBe(false) // Cuba is across the Windward Passage
    expect(networkComplete(run(COUNTRIES.map((c) => c.iso3)))).toBe(true)
  })
  it('reaches every country in the game from any start, islands included', () => {
    const seen = new Set(['FRA'])
    const stack = ['FRA']
    while (stack.length) for (const n of neighborsOf(stack.pop()!)) if (!seen.has(n)) (seen.add(n), stack.push(n))
    expect(COUNTRIES.filter((c) => !seen.has(c.iso3)).map((c) => c.name)).toEqual([])
  })
  it('crosses the sea to nearby islands, scored like a land hop', () => {
    const uk = judge(run(['DEU', 'FRA']), 'United Kingdom')
    expect(uk).toMatchObject({ kind: 'hop', from: 'FRA', seconds: 3, sea: true })
    expect(judge(run(['FRA', 'GBR']), 'Ireland')).toMatchObject({ kind: 'hop', sea: false }) // Northern Ireland: a land border
    expect(judge(run(['IDN', 'PNG']), 'Australia')).toMatchObject({ kind: 'hop', sea: true })
    expect(judge(run(['CHN', 'RUS']), 'Japan')).toMatchObject({ kind: 'hop', sea: true })
    const land = judge(run(['FRA', 'DEU']), 'Poland')
    const sea = judge(run(['DEU', 'FRA']), 'United Kingdom')
    if (land.kind !== 'hop' || sea.kind !== 'hop') throw new Error('unexpected')
    expect(sea.pts).toBe(land.pts) // Poland and the UK are both easy-tier: same points by land or sea
  })
  it('measures sea crossings from home coasts and over water only', () => {
    expect(isSeaLink('MUS', 'FRA')).toBe(false) // Réunion is overseas France
    expect(isSeaLink('MUS', 'MDG')).toBe(true)
    expect(neighborsOf('CHE')).toEqual(landNeighborsOf('CHE')) // landlocked: nothing across France
    expect(isSeaLink('FRA', 'DEU')).toBe(false) // land neighbours stay land
  })
  it('shares flags as emoji', () => {
    expect(flagEmoji('fr')).toBe('🇫🇷')
    const text = borderRunShare('Meridian', { ...run(['FRA', 'DEU']), score: 250 }, 'example.org')
    expect(text).toContain('2 countries 🇫🇷→🇩🇪')
    expect(text).toContain('250 pts')
  })
})
