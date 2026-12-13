// How each category looks on screen: tile name, blurb, colour and pixel icon.
import type { CategoryChoice } from '../engine/types'

export interface CategoryInfo {
  name: string
  sub: string
  badge: string
  color: string
  /** 8×8 pixel icon path. */
  icon: string
}

export const CATEGORY_INFO: Record<CategoryChoice, CategoryInfo> = {
  places: { name: 'Places', sub: 'Capitals, countries & borders on the map', badge: 'Map', color: '#ffd84a', icon: 'M2 0h4v1h1v3H6v1H5v2H3V5H2V4H1V1h1zM3 2v1h2V2z' },
  capitals: { name: 'Capitals', sub: 'Name the capital — or its country', badge: 'Type', color: '#ff8fb1', icon: 'M3 0h2v1h1v1H2V1h1zM1 2h6v1H1zM1 3h1v3H1zM3 3h2v3H3zM6 3h1v3H6zM0 6h8v2H0z' },
  flags: { name: 'Flags', sub: 'Name it or pick it', badge: 'Type · Pick', color: '#c9a3ff', icon: 'M1 0h1v8H1zM2 0h5v4H2z' },
  people: { name: 'People', sub: 'Population, lifespan, cities', badge: 'Numbers', color: '#7cc4e8', icon: 'M1 0h2v2H1zM5 0h2v2H5zM0 2h4v3H3v3H1V5H0zM4 2h4v3H7v3H5V5H4z' },
  economy: { name: 'Economy', sub: 'GDP, income, internet', badge: 'Numbers', color: '#8fd16f', icon: 'M2 0h4v1h1v1h1v4H7v1H6v1H2V7H1V6H0V2h1V1h1zM3 2v1h2v1H3v2h2V5H4V4h1V2z' },
  land: { name: 'Land', sub: 'Country sizes & forests', badge: 'Numbers', color: '#ffb877', icon: 'M3 1h1v1h1v1h1v1h1v1h1v3H0V5h1V4h1V2h1z' },
  history: { name: 'History', sub: 'Treaties, empires & independence', badge: 'Pick', color: '#e8dcc0', icon: 'M1 0h6v1h1v2H7v4h1v1H1V7H0V5h1V1h1zM2 2v1h4V2zM2 4v1h4V4z' },
  mixed: { name: 'Mixed bag', sub: 'A bit of everything', badge: 'All', color: '#fffdf2', icon: 'M0 0h8v8H0zM1 1v2h2V1zM5 1v2h2V1zM3 3v2h2V3zM1 5v2h2V5zM5 5v2h2V5z' },
}

/** Border Run isn't a question category, but it gets a mode button and picker like one. */
export const BORDER_RUN_INFO: CategoryInfo = { name: 'Border Run', sub: 'Name neighbouring countries — by land or sea — against the clock', badge: 'Type', color: '#ffd25e', icon: 'M0 1h3v1h1v2H3v1H0zM5 3h3v4H4V6h1zM3 3h2v1H3z' }

export const TILE_ORDER: CategoryChoice[] = ['places', 'capitals', 'flags', 'people', 'economy', 'land', 'history', 'mixed']

export function iconSvg(path: string, size = 18): string {
  return `<svg viewBox="0 0 8 8" width="${size}" height="${size}" shape-rendering="crispEdges" aria-hidden="true"><path d="${path}"/></svg>`
}
