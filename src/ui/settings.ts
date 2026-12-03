// Settings: volume, CRT scanlines, motion, colourblind grades, title-screen sky, and the
// keyboard shortcuts list. Settings are stored (app/storage.ts) and applied as data
// attributes on <html>, which the CSS and app/motion.ts read.
import { getSettings, updateSettings, type Settings } from '../app/storage'
import { sprite } from './pixel'
import { applySky } from './scene'
import { setVolume } from './sound'

const VOLUME_STEPS = [0.2, 0.4, 0.6, 0.8, 1]

/** Push settings onto the page. Called at startup and after every change. */
export function applySettings(s: Settings = getSettings()) {
  const html = document.documentElement
  html.dataset.motion = s.motion
  html.dataset.crt = s.crt ? 'on' : 'off'
  html.dataset.cb = s.colorblind ? 'on' : 'off'
  setVolume(s.volume)
  applySky(s.sky)
}

const GEAR = ['...WW...', '.W.WW.W.', '..WWWW..', 'WWW..WWW', 'WWW..WWW', '..WWWW..', '.W.WW.W.', '...WW...']

/** The gear button; wire it with `wireSettingsButtons(root, overlay)`. */
export function settingsButtonHtml(): string {
  return `<button class="px-icon open-settings" aria-label="Settings" title="Settings">${sprite(GEAR, { W: '#ffffff' }, 'gear')}</button>`
}

export function wireSettingsButtons(root: ParentNode, overlay: HTMLElement) {
  root.querySelectorAll('.open-settings').forEach((b) => b.addEventListener('click', () => openSettings(overlay)))
}

const seg = <T extends string>(name: keyof Settings, options: [T, string][], current: T) =>
  `<div class="set-seg" role="group" aria-label="${name}">${options
    .map(([v, label]) => `<button data-set="${name}" data-value="${v}" aria-pressed="${v === current}">${label}</button>`)
    .join('')}</div>`

const toggle = (name: keyof Settings, on: boolean, label: string) =>
  `<button class="set-toggle" data-set="${name}" role="switch" aria-checked="${on}" aria-label="${label}"><span></span></button>`

export function openSettings(overlay: HTMLElement) {
  // A game keeps running underneath; the dialog sits in its own layer so it never
  // replaces a postcard or other dialog in the shared overlay.
  const layer = document.createElement('div')
  layer.className = 'overlay settings-layer'
  overlay.parentElement!.appendChild(layer)

  const render = () => {
    const s = getSettings()
    layer.innerHTML = `
      <section class="px-panel settings-panel rise" role="dialog" aria-modal="true" aria-label="Settings">
        <header class="panel-head">
          <h2>Settings</h2>
          <button class="px-icon close" aria-label="Close">✕</button>
        </header>

        <div class="set-row">
          <span class="set-name">Sound</span>
          <div class="set-vol" role="group" aria-label="Volume">${VOLUME_STEPS.map(
            (v, i) => `<button data-set="volume" data-value="${v}" aria-label="Volume ${v * 100}%" aria-pressed="${s.volume >= v - 0.001}" style="height:${8 + i * 4}px"></button>`,
          ).join('')}</div>
          <p class="set-help">Volume. The speaker button still mutes instantly.</p>
        </div>
        <div class="set-row">
          <span class="set-name">CRT scanlines</span>
          ${toggle('crt', s.crt, 'CRT scanlines')}
          <p class="set-help">The retro screen lines on the title screen.</p>
        </div>
        <div class="set-row">
          <span class="set-name">Motion</span>
          ${seg('motion', [['auto', 'Auto'], ['reduce', 'Reduced'], ['full', 'Full']], s.motion)}
          <p class="set-help">Auto follows your device. Reduced turns off slides, shakes, countdowns and count-ups.</p>
        </div>
        <div class="set-row">
          <span class="set-name">Colourblind grades</span>
          ${toggle('colorblind', s.colorblind, 'Colourblind-friendly grade colours')}
          <p class="set-help set-swatches"><span>Grade colours in results, the route and the calendar:</span>
            <span class="sq-demo"><i class="sq sq-great"></i><i class="sq sq-good"></i><i class="sq sq-miss"></i></span></p>
        </div>
        <div class="set-row">
          <span class="set-name">Sky</span>
          ${seg('sky', [['auto', 'Auto'], ['dawn', 'Dawn'], ['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']], s.sky)}
          <p class="set-help">The title screen's time of day. Auto follows your local clock.</p>
        </div>

        <div class="set-keys">
          <h3 class="set-name">Keyboard shortcuts</h3>
          <dl>
            <dt><kbd>Enter</kbd></dt><dd>Submit, lock in the pin, or go to the next round</dd>
            <dt><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><kbd>4</kbd></dt><dd>Pick an answer option</dd>
            <dt><kbd>←</kbd><kbd>→</kbd></dt><dd>Pick a side in Higher / Lower</dd>
            <dt><kbd>Esc</kbd></dt><dd>Close a panel, or leave the game</dd>
          </dl>
        </div>
      </section>`
    layer.querySelector('.close')!.addEventListener('click', close)
    layer.querySelectorAll<HTMLButtonElement>('[data-set]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const key = btn.dataset.set as keyof Settings
        const patch: Partial<Settings> =
          key === 'crt' || key === 'colorblind'
            ? { [key]: btn.getAttribute('aria-checked') !== 'true' }
            : key === 'volume'
              ? { volume: Number(btn.dataset.value) }
              : { [key]: btn.dataset.value }
        applySettings(updateSettings(patch))
        render()
        layer.querySelector<HTMLButtonElement>(`[data-set="${key}"][aria-pressed="true"], [data-set="${key}"][role="switch"]`)?.focus()
      }),
    )
  }

  // Capture phase, so Escape closes the panel instead of reaching the game (which would quit).
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    close()
  }
  function close() {
    window.removeEventListener('keydown', onKey, true)
    layer.remove()
  }
  window.addEventListener('keydown', onKey, true)
  layer.addEventListener('click', (e) => e.target === layer && close())
  render()
  layer.querySelector<HTMLButtonElement>('.close')!.focus()
}
