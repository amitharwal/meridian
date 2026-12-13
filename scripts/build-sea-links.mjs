#!/usr/bin/env node
// Builds Border Run's sea crossings: pairs of countries whose coasts are close across the sea,
// so island countries (UK, Ireland, Japan, Australia…) can be reached. Decided with the owner
// on 2026-12-13:
//   • coasts within MAX_KM of each other ACROSS THE SEA are neighbours: the crossing must run over
//     water and never through a third country (Switzerland is not "near" Belgium over France);
//   • measured from each country's HOME territory only: the landmass holding its capital, plus
//     islands chained to it in steps of at most HOME_STEP_KM. So France's Réunion doesn't make
//     Mauritius "next to France", while Corsica, Tasmania or Okinawa still count;
//   • any group of countries still cut off (Iceland, Seychelles, Tuvalu…) is then joined to its
//     nearest country (shortest links first), so every country in the game can be reached.
// Land borders are not repeated here; they stay in countries.json.
//
//   Output: src/data/generated/sea-links.json  (never edit by hand — re-run this script)
//   Sources: world-atlas / Natural Earth 1:50m shapes, src/data/generated/countries.json
//   Offline and deterministic: no network, so it never changes the World Bank data.
//
//   Run: npm run sealinks   (and after every `npm run data`)
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { feature } = require('topojson-client')
const atlas = require('world-atlas/countries-50m.json')

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const IN_JSON = join(ROOT, 'src/data/generated/countries.json')
const OUT_JSON = join(ROOT, 'src/data/generated/sea-links.json')

const MAX_KM = 500
const HOME_STEP_KM = 1500
/** Most coast points kept per landmass for the distance search (more = slower, barely more exact). */
const MAX_POINTS = 600
/** Same as OBSERVER_STATES in src/engine/countries.ts: played as countries too. */
const OBSERVER_STATES = new Set(['PSE'])

const data = JSON.parse(readFileSync(IN_JSON, 'utf8'))
const countries = data.countries.filter((c) => (c.unMember && c.tier) || OBSERVER_STATES.has(c.iso3))
const byNumeric = new Map(countries.filter((c) => c.numeric).map((c) => [c.numeric, c]))

const rad = Math.PI / 180
function km([lon1, lat1], [lon2, lat2]) {
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}
const thin = (pts) => (pts.length <= MAX_POINTS ? pts : pts.filter((_, i) => i % Math.ceil(pts.length / MAX_POINTS) === 0))
function minKm(a, b) {
  let best = Infinity
  for (const p of a) for (const q of b) {
    const d = km(p, q)
    if (d < best) best = d
  }
  return best
}
/** Point in a polygon ring (planar is fine for "which landmass holds the capital"). */
function inRing([x, y], ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

// Landmasses per country (shapes sharing a code, like Australia + Ashmore Reef, together).
const parts = new Map()
for (const f of feature(atlas, atlas.objects.countries).features) {
  const c = f.geometry && byNumeric.get(String(f.id))
  if (!c) continue
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
  parts.set(c.iso3, [...(parts.get(c.iso3) ?? []), ...polys.map((p) => ({ outer: p[0], pts: thin(p[0]) }))])
}

/** Home coast points: the capital's landmass (else the biggest), plus islands chained to it. */
function homePoints(c) {
  const ps = parts.get(c.iso3)
  if (!ps) return c.capital ? [[c.capital.lon, c.capital.lat]] : [] // no shape on the map (Tuvalu)
  const cap = c.capital && [c.capital.lon, c.capital.lat]
  let start = cap ? ps.findIndex((p) => inRing(cap, p.outer)) : -1
  if (start < 0) start = ps.reduce((best, p, i) => (p.outer.length > ps[best].outer.length ? i : best), 0)
  const home = new Set([start])
  for (let grew = true; grew; ) {
    grew = false
    for (let i = 0; i < ps.length; i++) {
      if (home.has(i)) continue
      if ([...home].some((h) => minKm(ps[h].pts, ps[i].pts) <= HOME_STEP_KM)) {
        home.add(i)
        grew = true
      }
    }
  }
  return [...home].flatMap((i) => ps[i].pts)
}

// Every shape (territories too: Greenland or Western Sahara are land in the way all the same).
const ALL_RINGS = feature(atlas, atlas.objects.countries).features
  .filter((f) => f.geometry)
  .flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map((p) => {
    const ring = p[0]
    const c = byNumeric.get(String(f.id))
    const lons = ring.map((q) => q[0])
    const lats = ring.map((q) => q[1])
    return { iso3: c?.iso3 ?? `#${f.id ?? f.properties.name}`, ring, w: Math.min(...lons), e: Math.max(...lons), s: Math.min(...lats), n: Math.max(...lats) }
  }))
/** Whose land a point is on (iso3, or another shape's tag), or null for sea. */
function landAt(p) {
  for (const r of ALL_RINGS) if (p[0] >= r.w && p[0] <= r.e && p[1] >= r.s && p[1] <= r.n && inRing(p, r.ring)) return r.iso3
  return null
}
/** A straight crossing from a's coast to b's: over water, never over a third country's land. */
function crossesSea(p, q, a, b) {
  if (Math.abs(p[0] - q[0]) > 180) return true // across the date line: open Pacific
  let sea = 0
  const N = 9
  for (let k = 1; k <= N; k++) {
    const t = k / (N + 1)
    const owner = landAt([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
    if (owner === null) sea++
    else if (owner !== a && owner !== b) return false
  }
  return sea >= Math.ceil(N / 3)
}
/** Shortest sea crossing (km) between two point sets, if one is within MAX_KM; tries the closest pairs first. */
function seaCrossingKm(A, B, a, b) {
  const cands = A.map((p) => {
    let best = Infinity
    let to = null
    for (const q of B) {
      const d = km(p, q)
      if (d < best) [best, to] = [d, q]
    }
    return { p, q: to, d: best }
  })
    .filter((c) => c.d <= MAX_KM)
    .sort((x, y) => x.d - y.d)
  // Try the closest few dozen, spread out so one blocked headland doesn't hide a clear strait.
  const step = Math.max(1, Math.floor(cands.length / 40))
  for (let i = 0; i < cands.length; i += i < 10 ? 1 : step) if (crossesSea(cands[i].p, cands[i].q, a, b)) return cands[i].d
  return Infinity
}

const home = new Map(countries.map((c) => [c.iso3, homePoints(c)]))
const box = new Map(
  [...home].map(([iso3, pts]) => [iso3, { s: Math.min(...pts.map((p) => p[1])), n: Math.max(...pts.map((p) => p[1])) }]),
)
const landPair = (a, b) => a.neighbors.includes(b.iso3) || b.neighbors.includes(a.iso3)
/** Lower bound on the distance between two countries' home coasts, from latitude alone. */
const latGapKm = (a, b) => Math.max(0, box.get(a).s - box.get(b).n, box.get(b).s - box.get(a).n) * 111.2

// All candidate pairs with their distance. Far pairs are only measured when needed below.
const ids = countries.map((c) => c.iso3).filter((id) => home.get(id).length).sort()
const byIso3 = new Map(countries.map((c) => [c.iso3, c]))
const pairs = []
for (let i = 0; i < ids.length; i++) {
  for (let j = i + 1; j < ids.length; j++) {
    const [a, b] = [ids[i], ids[j]]
    if (landPair(byIso3.get(a), byIso3.get(b)) || latGapKm(a, b) > MAX_KM) continue
    const d = seaCrossingKm(home.get(a), home.get(b), a, b)
    if (d <= MAX_KM) pairs.push([a, b, d])
  }
}

// Union-find over land borders + close sea crossings.
const parent = new Map(ids.map((id) => [id, id]))
const find = (x) => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x))), parent.get(x)))
const join2 = (a, b) => parent.set(find(a), find(b))
for (const c of countries) for (const n of c.neighbors) if (parent.has(c.iso3) && parent.has(n)) join2(c.iso3, n)
for (const [a, b] of pairs) join2(a, b)

// Cut-off groups: join each to its nearest country outside it, shortest links first, until one network.
const links = pairs.map(([a, b, d]) => ({ a, b, km: Math.round(d) }))
for (;;) {
  const groups = new Map()
  for (const id of ids) groups.set(find(id), [...(groups.get(find(id)) ?? []), id])
  if (groups.size === 1) break
  let best = null
  for (const group of groups.values()) {
    if (group.length > ids.length / 2) continue // the big network reaches out from the islands' side
    for (const a of group) {
      for (const b of ids) {
        if (find(b) === find(a)) continue
        if (best && latGapKm(a, b) >= best.km) continue
        const d = minKm(home.get(a), home.get(b))
        if (!best || d < best.km) best = { a, b, km: d }
      }
    }
  }
  const [a, b] = [best.a, best.b].sort()
  links.push({ a, b, km: Math.round(best.km), nearest: true })
  join2(a, b)
}

links.sort((x, y) => (x.a + x.b).localeCompare(y.a + y.b))
writeFileSync(
  OUT_JSON,
  JSON.stringify(
    { about: `Border Run sea crossings: home coasts within ${MAX_KM} km, plus nearest links for cut-off islands. Built by scripts/build-sea-links.mjs.`, maxKm: MAX_KM, links },
    null,
    1,
  ) + '\n',
)
const name = (id) => byIso3.get(id).name
console.log(`Sea links: ${links.length} (${links.filter((l) => l.nearest).length} nearest-country links for cut-off islands)`)
for (const l of links.filter((l) => l.nearest)) console.log(`  nearest: ${name(l.a)} – ${name(l.b)} ${l.km} km`)
