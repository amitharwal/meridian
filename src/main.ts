// App entry point. One shell (world map + overlays) lives for the whole session;
// screens take turns rendering into it: title (home) ↔ atlas ↔ game.
import type { Nav } from './app/nav'
import './styles/index.css'
import { mountAtlas } from './ui/atlas'
import { mountBorderRun } from './ui/game/BorderRun'
import { mountGame } from './ui/game/GameScreen'
import { applySettings } from './ui/settings'
import { createShell } from './ui/shell'
import { mountTitle } from './ui/title'

applySettings()
const shell = createShell(document.querySelector<HTMLDivElement>('#app')!)
let unmount: (() => void) | null = null

const show = (mount: () => () => void) => {
  unmount?.()
  unmount = mount()
}

const nav: Nav = {
  home: () => show(() => mountTitle(shell, nav)),
  atlas: () => show(() => mountAtlas(shell, nav)),
  play: (config) => show(() => mountGame(shell, config, nav)),
  borderRun: (difficulty) => show(() => mountBorderRun(shell, difficulty, nav)),
}

nav.home()
