#!/usr/bin/env node
// Builds the country dataset the game generates every question from.
//
//   Output: src/data/generated/countries.json  (never edit by hand — re-run this script)
//           public/flags/<iso2>.svg
//
//   Sources (all vetted / openly licensed):
//     • World Bank Open Data API (CC BY 4.0) — country list, capitals + coordinates, indicators
//     • i18n-iso-countries (MIT)            — ISO 3166 names, aliases, numeric codes
//     • world-atlas / Natural Earth (PD)    — country shapes → land neighbours
//     • flag-icons (MIT)                    — flag SVGs
//
//   Run: npm run data
//
// To add a statistic: add it to INDICATORS below, re-run, then describe it in
// src/engine/stats.ts (the test suite checks the two lists match).
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const iso = require('i18n-iso-countries')
iso.registerLocale(require('i18n-iso-countries/langs/en.json'))
const { neighbors } = require('topojson-client')
const atlas = require('world-atlas/countries-50m.json')

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_JSON = join(ROOT, 'src/data/generated/countries.json')
const FLAG_SRC = join(ROOT, 'node_modules/flag-icons/flags/4x3')
const FLAG_OUT = join(ROOT, 'public/flags')
const WB = 'https://api.worldbank.org/v2'

/** World Bank indicators to fetch. Keys must match StatKey in src/engine/stats.ts. */
const INDICATORS = {
  population: 'SP.POP.TOTL',
  gdp: 'NY.GDP.MKTP.CD',
  gdpPerCapita: 'NY.GDP.PCAP.CD',
  area: 'AG.LND.TOTL.K2',
  lifeExpectancy: 'SP.DYN.LE00.IN',
  fertility: 'SP.DYN.TFRT.IN',
  urban: 'SP.URB.TOTL.IN.ZS',
  forest: 'AG.LND.FRST.ZS',
  internet: 'IT.NET.USER.ZS',
  density: 'EN.POP.DNST',
  over65: 'SP.POP.65UP.TO.ZS',
}

/** Not UN member states: kept in the file, but the game only asks about the 193 UN members. */
const NOT_UN_MEMBER = new Set([
  'ABW', 'ASM', 'BMU', 'CHI', 'CUW', 'CYM', 'FRO', 'GIB', 'GRL', 'GUM', 'HKG', 'IMN', 'MAC', 'MAF',
  'MNP', 'NCL', 'PRI', 'PSE', 'PYF', 'SXM', 'TCA', 'VGB', 'VIR', 'XKX',
])

/** Display names where the ISO/World Bank form is long or dated. Original names stay accepted as answers. */
const NAME_OVERRIDES = {
  BRN: 'Brunei', CHN: 'China', CIV: "Côte d'Ivoire", CPV: 'Cabo Verde', CZE: 'Czechia',
  FSM: 'Micronesia', GMB: 'The Gambia', IRN: 'Iran', LAO: 'Laos', MDA: 'Moldova',
  MKD: 'North Macedonia', RUS: 'Russia', SYR: 'Syria', TZA: 'Tanzania', TUR: 'Türkiye',
  USA: 'United States', VNM: 'Vietnam', COD: 'DR Congo', COG: 'Republic of the Congo',
  PRK: 'North Korea', KOR: 'South Korea', XKX: 'Kosovo', CHI: 'Channel Islands',
  BHS: 'The Bahamas', VGB: 'British Virgin Islands', VIR: 'U.S. Virgin Islands',
}
/** Extra accepted answers for typed country names. */
const EXTRA_NAMES = {
  TUR: ['Turkey'], CPV: ['Cape Verde'], CZE: ['Czech Republic'], COD: ['Democratic Republic of the Congo', 'DRC', 'Congo-Kinshasa'],
  COG: ['Congo', 'Congo-Brazzaville'], GBR: ['UK', 'Great Britain', 'Britain'], USA: ['USA', 'America'],
  ARE: ['UAE'], MMR: ['Burma'], SWZ: ['Swaziland'], TLS: ['East Timor'], NLD: ['Holland'],
  BHS: ['Bahamas'], GMB: ['Gambia'], CIV: ['Ivory Coast'],
}

/** Capital fixes where World Bank data is dated, ambiguous or unaccented. First entry is the one shown. */
const CAPITAL_OVERRIDES = {
  UKR: { answers: ['Kyiv', 'Kiev'] },
  PLW: { answers: ['Ngerulmud', 'Melekeok'], lat: 7.5006, lon: 134.6242 },
  BDI: { answers: ['Gitega', 'Bujumbura'], lat: -3.4271, lon: 29.9246 },
  BOL: { answers: ['Sucre', 'La Paz'] },
  ZAF: { answers: ['Pretoria', 'Cape Town', 'Bloemfontein'] },
  BEN: { answers: ['Porto-Novo', 'Cotonou'] },
  SWZ: { answers: ['Mbabane', 'Lobamba'] },
  MYS: { answers: ['Kuala Lumpur', 'Putrajaya'] },
  LKA: { answers: ['Sri Jayawardenepura Kotte', 'Kotte', 'Colombo'] },
  USA: { answers: ['Washington, D.C.', 'Washington', 'Washington DC'] },
  KIR: { answers: ['South Tarawa', 'Tarawa'] },
  NRU: null, // Nauru has no official capital
  ALB: { answers: ['Tirana', 'Tirane'] },
  BRA: { answers: ['Brasília'] }, COL: { answers: ['Bogotá'] }, CMR: { answers: ['Yaoundé'] },
  PRY: { answers: ['Asunción'] }, ISL: { answers: ['Reykjavík'] }, TGO: { answers: ['Lomé'] },
  CRI: { answers: ['San José'] }, MDA: { answers: ['Chișinău', 'Chisinau'] }, MDV: { answers: ['Malé'] },
  STP: { answers: ['São Tomé'] }, ATG: { answers: ["St. John's", "Saint John's"] },
  GRD: { answers: ["St. George's", "Saint George's"] }, MMR: { answers: ['Naypyidaw', 'Nay Pyi Taw'] },
  MNG: { answers: ['Ulaanbaatar', 'Ulan Bator'] }, VNM: { answers: ['Hanoi', 'Ha Noi'] },
  ITA: { answers: ['Rome', 'Roma'] }, IND: { answers: ['New Delhi', 'Delhi'] },
}

/**
 * Difficulty tiers. Every UN member is ranked by the average of its GDP rank
 * and population rank (bigger = more familiar = easier) and split into tiers of
 * these sizes. TIER_OVERRIDES pins individual countries when the ranking misjudges
 * how well-known they are.
 */
const TIER_SIZES = { easy: 50, medium: 60 } // the rest are hard
const TIER_OVERRIDES = {
  // e.g. CHE: 'easy',
}

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
      return await res.json()
    } catch (err) {
      if (attempt >= 3) throw new Error(`Failed to fetch ${url}: ${err.message}`)
      await new Promise((r) => setTimeout(r, 1000 * attempt))
    }
  }
}

async function fetchIndicator(id) {
  // mrnev=1: the most recent non-empty value for each country.
  const [, rows] = await getJson(`${WB}/country/all/indicator/${id}?format=json&mrnev=1&per_page=400`)
  const byIso3 = {}
  for (const r of rows ?? []) if (r.value !== null) byIso3[r.countryiso3code] = { value: r.value, year: Number(r.date) }
  return byIso3
}

const unique = (list) => {
  const seen = new Set()
  return list.filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()))
}

function computeTiers(countries) {
  const un = countries.filter((c) => c.unMember)
  const rank = (key) => {
    const sorted = [...un].sort((a, b) => (b.stats[key]?.value ?? 0) - (a.stats[key]?.value ?? 0))
    return new Map(sorted.map((c, i) => [c.iso3, i]))
  }
  const gdp = rank('gdp')
  const pop = rank('population')
  const ordered = [...un].sort((a, b) => gdp.get(a.iso3) + pop.get(a.iso3) - (gdp.get(b.iso3) + pop.get(b.iso3)))
  const tiers = {}
  ordered.forEach((c, i) => {
    tiers[c.iso3] = TIER_OVERRIDES[c.iso3] ?? (i < TIER_SIZES.easy ? 'easy' : i < TIER_SIZES.easy + TIER_SIZES.medium ? 'medium' : 'hard')
  })
  return tiers
}

/** Land neighbours from shared borders in the Natural Earth 1:50m shapes. */
function computeNeighbors() {
  const geoms = atlas.objects.countries.geometries
  const adjacency = neighbors(geoms)
  const byNumeric = {}
  geoms.forEach((g, i) => {
    const ids = adjacency[i].map((j) => geoms[j].id).filter(Boolean)
    if (g.id) byNumeric[g.id] = [...new Set([...(byNumeric[g.id] ?? []), ...ids])]
  })
  return byNumeric
}

async function main() {
  console.log('Fetching World Bank country list…')
  const [, rows] = await getJson(`${WB}/country?format=json&per_page=400`)
  const wbCountries = rows.filter((r) => r.region.id !== 'NA') // drop regional/income aggregates

  const stats = {}
  for (const [key, id] of Object.entries(INDICATORS)) {
    console.log(`Fetching ${key} (${id})…`)
    stats[key] = await fetchIndicator(id)
  }

  const mapIds = new Set(atlas.objects.countries.geometries.map((g) => String(g.id)))
  const neighborsByNumeric = computeNeighbors()
  mkdirSync(FLAG_OUT, { recursive: true })

  const countries = wbCountries.map((r) => {
    const iso3 = r.id
    const iso2 = r.iso2Code.toLowerCase()
    const numeric = iso.alpha3ToNumeric(iso3) ?? null
    const isoNames = iso.getName(iso3, 'en', { select: 'all' }) ?? []
    const name = NAME_OVERRIDES[iso3] ?? isoNames[0] ?? r.name

    let capital = null
    const override = CAPITAL_OVERRIDES[iso3]
    if (override !== null && (override || r.capitalCity)) {
      capital = {
        answers: override?.answers ?? [r.capitalCity],
        lat: override?.lat ?? Number(r.latitude),
        lon: override?.lon ?? Number(r.longitude),
      }
    }

    const flagFile = join(FLAG_SRC, `${iso2}.svg`)
    const hasFlag = existsSync(flagFile)
    if (hasFlag) copyFileSync(flagFile, join(FLAG_OUT, `${iso2}.svg`))

    const values = {}
    for (const key of Object.keys(INDICATORS)) if (stats[key][iso3]) values[key] = stats[key][iso3]

    return {
      iso3,
      iso2,
      numeric,
      name,
      names: unique([name, ...isoNames, r.name, ...(EXTRA_NAMES[iso3] ?? [])]),
      region: r.region.value.trim(),
      unMember: !NOT_UN_MEMBER.has(iso3),
      onMap: numeric !== null && mapIds.has(numeric),
      flag: hasFlag,
      capital,
      stats: values,
      neighbors: [], // filled below (needs the full list)
      tier: null,
    }
  })

  const byNumeric = new Map(countries.filter((c) => c.numeric).map((c) => [c.numeric, c]))
  for (const c of countries) {
    c.neighbors = (neighborsByNumeric[c.numeric] ?? []).map((n) => byNumeric.get(n)?.iso3).filter(Boolean).sort()
  }
  const tiers = computeTiers(countries)
  for (const c of countries) c.tier = tiers[c.iso3] ?? null

  const data = {
    generatedAt: new Date().toISOString(),
    sources: {
      worldBank: { name: 'World Bank Open Data', url: 'https://data.worldbank.org', license: 'CC BY 4.0' },
      flags: { name: 'flag-icons', url: 'https://github.com/lipis/flag-icons', license: 'MIT' },
      shapes: { name: 'Natural Earth via world-atlas', url: 'https://www.naturalearthdata.com', license: 'Public domain' },
      names: { name: 'ISO 3166-1 via i18n-iso-countries', url: 'https://github.com/michaelwittig/node-i18n-iso-countries', license: 'MIT' },
    },
    indicators: INDICATORS,
    countries,
  }
  mkdirSync(dirname(OUT_JSON), { recursive: true })
  writeFileSync(OUT_JSON, JSON.stringify(data, null, 1) + '\n')

  const un = countries.filter((c) => c.unMember)
  console.log(`\nWrote ${countries.length} countries (${un.length} UN members) → ${OUT_JSON}`)
  console.log('Tiers:', ['easy', 'medium', 'hard'].map((t) => `${t} ${un.filter((c) => c.tier === t).length}`).join(', '))
  console.log(`Flags: ${countries.filter((c) => c.flag).length} · with land neighbours: ${un.filter((c) => c.neighbors.length).length}`)
  for (const key of Object.keys(INDICATORS)) {
    const years = un.map((c) => c.stats[key]?.year).filter(Boolean)
    console.log(`  ${key.padEnd(15)} ${String(years.length).padStart(3)}/${un.length}  ${Math.min(...years)}–${Math.max(...years)}`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
