// Pixel-art helpers: sprites are drawn from text rows, one character per pixel,
// and rendered as crisp SVG rectangles (merged into horizontal runs per colour).

/** Render rows of characters as an SVG sprite. '.' or ' ' is transparent. */
export function sprite(rows: string[], palette: Record<string, string>, className = ''): string {
  const w = Math.max(...rows.map((r) => r.length))
  const h = rows.length
  const byColor = new Map<string, string>()
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const ch = row[x]
      if (ch === '.' || ch === ' ' || !palette[ch]) {
        x++
        continue
      }
      let run = 1
      while (row[x + run] === ch) run++
      byColor.set(ch, (byColor.get(ch) ?? '') + `M${x} ${y}h${run}v1h-${run}z`)
      x += run
    }
  })
  const paths = [...byColor].map(([ch, d]) => `<path d="${d}" fill="${palette[ch]}"/>`).join('')
  return `<svg class="${className}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">${paths}</svg>`
}

/** A stepped (pixel) ridge line across `width` units, `height` tall, as an SVG path. */
export function ridge(width: number, height: number, peaks: number[], step = 2): string {
  let d = `M0 ${height}`
  for (let x = 0; x <= width; x += step) {
    // Sum of soft bumps at the given peak positions (0–1), quantised to the pixel grid.
    const y = peaks.reduce((acc, p, i) => {
      const dist = Math.abs(x / width - p) * (6 + i)
      return Math.min(acc, height * (0.15 + Math.min(1, dist) * 0.85))
    }, height)
    const qy = Math.round(y / step) * step
    d += `L${x} ${qy}L${x + step} ${qy}`
  }
  return `${d}L${width} ${height}Z`
}

// ---------- Sprites ----------

export const BALLOON = [
  '.....AAAAAA.....',
  '...AACCAACCAA...',
  '..AACCAAAACCAA..',
  '.AACCAAAAAACCAA.',
  '.ACCAAAAAAAACCA.',
  'AACAAAAAAAAAACAA',
  'ACCAAAAAAAAAACCA',
  'ACAAAAAAAAAAAACA',
  'ACCAAAAAAAAAACCA',
  '.ACAAAAAAAAAACA.',
  '.AACCAAAAAACCAA.',
  '..AACAAAAAACAA..',
  '...AACCAACCAA...',
  '....AAAAAAAA....',
  '.....R....R.....',
  '.....R....R.....',
  '......R..R......',
  '......BBBB......',
  '......BBBB......',
  '.......BB.......',
]
export const BALLOON_COLORS = { A: '#e8553e', C: '#f6e7c8', R: '#3b2a1e', B: '#8a5a2b' }

export const SUN = [
  '...YYYYY...',
  '.YYYYYYYYY.',
  '.YYYYYYYYY.',
  'YYYYYYYYYYY',
  'YYYYYYYYYYY',
  'YYYYYYYYYYY',
  'YYYYYYYYYYY',
  'YYYYYYYYYYY',
  '.YYYYYYYYY.',
  '.YYYYYYYYY.',
  '...YYYYY...',
]

export const MOON = [
  '...MMMMM...',
  '.MMMMMSMMM.',
  '.MMSMMMMMM.',
  'MMMMMMMMMSM',
  'MMMMMMMMMMM',
  'MSMMMMMSMMM',
  'MMMMMMMMMMM',
  'MMMMSMMMMMM',
  '.MMMMMMMSM.',
  '.MMMMMMMMM.',
  '...MMMMM...',
]

export const CLOUD = [
  '..........WWWWWW..........',
  '.......WWWWWWWWWWW........',
  '.....WWWWWWWWWWWWWWW......',
  '...WWWWWWWWWWWWWWWWWWWW...',
  '.WWWWWWWWWWWWWWWWWWWWWWWW.',
  'WWWWWWWWWWWWWWWWWWWWWWWWWW',
  'SSSSSSSSSSSSSSSSSSSSSSSSSS',
]
export const CLOUD_COLORS = { W: '#ffffff', S: '#d9ebf7' }

/** Small pine tree for the forest line. */
export const PINE = ['..G..', '.GGG.', 'GGGGG', '.GGG.', 'GGGGG', '..T..']
export const PINE_COLORS = { G: '#1f5b3a', T: '#3b2a1e' }
