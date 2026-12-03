// The atlas: the full world map showing every country you've discovered in
// natural colour (the rest is fogged). A side panel shows your progress; hover
// names a country, click opens its card.
import type { Nav } from '../app/nav'
import { discoveredNumerics, getDiscovered, getStats } from '../app/storage'
import { ATLAS_TOTAL, regionProgress } from '../engine/atlas'
import { countryByNumeric, flagUrl, type Country } from '../engine/countries'
import { dateKey, keyToDate } from '../engine/daily'
import { STATS, statOf } from '../engine/stats'
import type { StatKey } from '../engine/types'
import { esc, fmtInt } from './dom'
import type { Shell } from './shell'
import { settingsButtonHtml, wireSettingsButtons } from './settings'
import { sfx, soundToggleHtml, wireSoundToggles } from './sound'

const SHORT_DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

export function mountAtlas(shell: Shell, nav: Nav): () => void {
  const found = getDiscovered()
  const foundSet = new Set(Object.keys(found))
  const count = foundSet.size
  const stats = getStats(dateKey())
  const regions = regionProgress(foundSet)

  shell.setMode('atlas')
  shell.map.setDiscovered(discoveredNumerics())

  shell.screen.innerHTML = `
    <aside class="px-panel atlas-panel">
      <div class="atlas-top"><button class="px-chip back">◀ Back</button><span class="atlas-top-icons">${settingsButtonHtml()}${soundToggleHtml()}</span></div>
      <h2 class="panel-title">Your atlas</h2>
      <div class="atlas-count"><strong>${count}</strong><span>/ ${ATLAS_TOTAL} countries</span></div>
      <div class="px-bar"><span style="width:${(count / ATLAS_TOTAL) * 100}%"></span></div>
      <p class="panel-sub">${count ? 'Hover or tap a country to see what you’ve learned.' : 'Answer questions well to colour in the world.'}</p>
      <ul class="regions">
        ${regions.map((r) => `<li><span class="r-name">${esc(r.region)}</span><span class="px-bar small"><span style="width:${(r.found / r.total) * 100}%"></span></span><span class="r-n">${r.found}/${r.total}</span></li>`).join('')}
      </ul>
      <div class="atlas-stats">
        <span><b>${stats.streak}</b> day streak</span>
        <span><b>${stats.best}</b> best</span>
        <span><b>${stats.average === null ? '—' : fmtInt(stats.average)}</b> avg daily</span>
      </div>
    </aside>`

  const panel = shell.screen.querySelector<HTMLElement>('.atlas-panel')!
  const narrow = window.matchMedia('(max-width: 760px)').matches
  shell.frameMapAround(narrow ? { bottom: panel } : { left: panel })
  shell.map.reset()

  panel.querySelector('.back')!.addEventListener('click', () => nav.home())
  wireSoundToggles(panel)
  wireSettingsButtons(panel, shell.overlay)
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && nav.home()
  document.addEventListener('keydown', onKey)

  const tip = shell.tooltip
  shell.map.onCountryHover = (numeric, at) => {
    const c = numeric ? countryByNumeric(numeric) : undefined
    if (!c) return void (tip.hidden = true)
    tip.hidden = false
    tip.innerHTML = `${esc(c.name)}${found[c.iso3] ? ' <span class="tip-tag ok">◆</span>' : ' <span class="tip-tag">unexplored</span>'}`
    tip.style.transform = `translate(${at.x + 14}px, ${at.y + 14}px)`
  }
  shell.map.onCountryClick = (numeric) => {
    tip.hidden = true
    const c = numeric ? countryByNumeric(numeric) : undefined
    if (!c) {
      shell.cards.innerHTML = ''
      shell.map.highlight([], { focus: false })
      return
    }
    sfx.select()
    shell.map.highlight([{ id: c.numeric! }], { focus: false })
    shell.cards.innerHTML = countryCard(c, found[c.iso3])
    shell.cards.querySelector('.close')!.addEventListener('click', () => {
      shell.cards.innerHTML = ''
      shell.map.highlight([], { focus: false })
    })
  }

  return () => {
    document.removeEventListener('keydown', onKey)
    shell.map.onCountryHover = undefined
    shell.map.onCountryClick = undefined
    shell.map.highlight([], { focus: false })
    tip.hidden = true
    shell.cards.innerHTML = ''
  }
}

function countryCard(c: Country, discoveredOn: string | undefined): string {
  const head = `
    <button class="px-icon close" aria-label="Close">✕</button>
    <div class="cc-head">
      ${c.flag ? `<img src="${flagUrl(c)}" alt="" />` : ''}
      <div><h3>${esc(c.name)}</h3><span class="cc-region">${esc(c.region)}</span></div>
    </div>`
  if (!discoveredOn) {
    return `<article class="px-panel country-card locked">${head}
      <p class="cc-locked">Unexplored. Answer a question about ${esc(c.name)} to add it to your atlas and unlock its facts.</p>
    </article>`
  }
  const fact = (key: StatKey, strip = '') => {
    const s = statOf(c, key)
    return s ? STATS[key].format(s.value).replace(strip, '') : undefined
  }
  const facts: [string, string | undefined][] = [
    ['Capital', c.capital?.answers[0]],
    ['Population', fact('population', ' people')],
    ['Land area', fact('area')],
    ['GDP per person', fact('gdpPerCapita')],
    ['Life expectancy', fact('lifeExpectancy')],
    ['Forest cover', fact('forest')],
  ]
  return `<article class="px-panel country-card">${head}
    <dl>${facts.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v!)}</dd></div>`).join('')}</dl>
    <p class="cc-foot">Discovered ${SHORT_DATE.format(keyToDate(discoveredOn))} · World Bank data</p>
  </article>`
}
