// Retro sound effects, synthesised live with the Web Audio API (square/triangle
// chiptune blips) — no audio files to load or license. Muting is remembered.
//
// Browsers only allow audio after a user gesture; every effect here is triggered
// by (or after) a click or key press, and the AudioContext is created lazily.
import { getMuted, getSettings, setMuted } from '../app/storage'
import { sprite } from './pixel'

type Wave = OscillatorType
interface Note {
  /** Frequency in Hz (0 = rest). */
  f: number
  /** Start offset in seconds. */
  at: number
  dur: number
  wave?: Wave
  vol?: number
  /** Slide to this frequency over the note. */
  to?: number
}

const MASTER_VOLUME = 0.16
let ctx: AudioContext | null = null
let master: GainNode | null = null
let muted = getMuted()
let volume = getSettings().volume

/** Settings → Sound volume (0–1). */
export function setVolume(v: number) {
  volume = v
  if (master) master.gain.value = MASTER_VOLUME * volume
}

function audio(): AudioContext | null {
  if (muted) return null
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    master = ctx.createGain()
    master.gain.value = MASTER_VOLUME * volume
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function play(notes: Note[]) {
  const ac = audio()
  if (!ac || !master) return
  const t0 = ac.currentTime + 0.01
  for (const n of notes) {
    if (!n.f) continue
    const osc = ac.createOscillator()
    const env = ac.createGain()
    osc.type = n.wave ?? 'square'
    osc.frequency.setValueAtTime(n.f, t0 + n.at)
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, t0 + n.at + n.dur)
    const v = n.vol ?? 1
    // Short attack, exponential decay: the classic "blip".
    env.gain.setValueAtTime(0.0001, t0 + n.at)
    env.gain.exponentialRampToValueAtTime(v, t0 + n.at + 0.008)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.dur)
    osc.connect(env).connect(master)
    osc.start(t0 + n.at)
    osc.stop(t0 + n.at + n.dur + 0.02)
  }
}

/** Notes in Hz (equal temperament). */
const N = { C4: 262, E4: 330, G4: 392, A4: 440, C5: 523, D5: 587, E5: 659, G5: 784, A5: 880, C6: 1047, E6: 1319, G6: 1568 }

const arp = (freqs: number[], step: number, dur: number, wave: Wave = 'square', vol = 0.7): Note[] =>
  freqs.map((f, i) => ({ f, at: i * step, dur, wave, vol }))

export const sfx = {
  /** Menu buttons and chips. */
  click: () => play([{ f: 880, at: 0, dur: 0.05, vol: 0.35 }]),
  /** "Set off" — a little ascending fanfare. */
  start: () => play([...arp([N.C5, N.E5, N.G5], 0.07, 0.09), { f: N.C6, at: 0.21, dur: 0.28, vol: 0.8 }]),
  /** A new question appears. */
  question: () => play([{ f: N.G5, at: 0, dur: 0.06, wave: 'triangle', vol: 0.5 }, { f: N.C6, at: 0.06, dur: 0.1, wave: 'triangle', vol: 0.5 }]),
  /** Dropping or moving the pin. */
  pin: () => play([{ f: 900, to: 300, at: 0, dur: 0.09, wave: 'triangle', vol: 0.7 }]),
  /** Answer submitted. */
  lock: () => play([{ f: 220, at: 0, dur: 0.05, vol: 0.5 }, { f: 440, at: 0.05, dur: 0.08, vol: 0.5 }]),
  /** Countdown tick in the last seconds (higher on the final one). */
  tick: (final = false) => play([{ f: final ? 1320 : 990, at: 0, dur: 0.045, vol: 0.4 }]),
  timeUp: () => play([{ f: 196, at: 0, dur: 0.18, vol: 0.6 }, { f: 147, at: 0.18, dur: 0.3, vol: 0.6 }]),
  perfect: () => play([...arp([N.C5, N.E5, N.G5, N.C6, N.E6], 0.06, 0.09), { f: N.G6, at: 0.3, dur: 0.3, vol: 0.7 }]),
  great: () => play(arp([N.E5, N.G5, N.C6], 0.07, 0.12)),
  good: () => play(arp([N.A4, N.D5], 0.08, 0.14, 'triangle', 0.8)),
  miss: () => play([{ f: 330, to: 110, at: 0, dur: 0.32, wave: 'sawtooth', vol: 0.35 }]),
  /** The grade stamp landing. */
  stamp: () => play([{ f: 140, to: 60, at: 0, dur: 0.12, wave: 'square', vol: 0.6 }]),
  /** Points landing in the score. */
  coin: () => play([{ f: N.A5 * 1.12, at: 0, dur: 0.06, vol: 0.5 }, { f: N.E6, at: 0.06, dur: 0.16, vol: 0.5 }]),
  /** Losing a life. */
  hurt: () => play([{ f: 400, to: 150, at: 0, dur: 0.12, vol: 0.5 }, { f: 300, to: 100, at: 0.13, dur: 0.16, vol: 0.5 }]),
  /** A country discovered for the atlas. */
  discover: () => play(arp([N.G5, N.C6, N.E6, N.G6], 0.05, 0.12, 'triangle', 0.6)),
  /** End of game. */
  results: () => play([...arp([N.C5, N.G4, N.C5, N.E5, N.G5], 0.11, 0.12), { f: N.C6, at: 0.55, dur: 0.45, vol: 0.8 }]),
  /** Countdown before the daily: 3, 2, 1… */
  count: () => play([{ f: 440, at: 0, dur: 0.09, vol: 0.5 }]),
  go: () => play([{ f: 880, at: 0, dur: 0.18, vol: 0.6 }, { f: 1320, at: 0, dur: 0.18, wave: 'triangle', vol: 0.4 }]),
  /** A passport stamp earned: thud, then a bright jingle. */
  stampEarned: () => play([{ f: 150, to: 60, at: 0, dur: 0.12, vol: 0.6 }, ...arp([N.E5, N.A5, N.C6, N.E6], 0.07, 0.1, 'square', 0.55).map((n) => ({ ...n, at: n.at + 0.14 }))]),
  /** Tapping a country on the atlas. */
  select: () => play([{ f: 660, at: 0, dur: 0.05, wave: 'triangle', vol: 0.5 }]),
}

// ---------- Mute toggle ----------

const SPEAKER_ON = ['...W.....', '..WW..W..', 'WWWW...W.', 'WWWW.W.W.', 'WWWW.W.W.', 'WWWW...W.', '..WW..W..', '...W.....']
const SPEAKER_OFF = ['...W.....', '..WW.....', 'WWWW.W.W.', 'WWWW..W..', 'WWWW..W..', 'WWWW.W.W.', '..WW.....', '...W.....']

const icon = () => sprite(muted ? SPEAKER_OFF : SPEAKER_ON, { W: '#ffffff' }, 'speaker')

/** A mute button; wire it with `wireSoundToggles(root)`. */
export function soundToggleHtml(): string {
  return `<button class="px-icon sound-toggle" aria-pressed="${muted}" aria-label="${muted ? 'Unmute sound' : 'Mute sound'}" title="${muted ? 'Sound off' : 'Sound on'}">${icon()}</button>`
}

export function wireSoundToggles(root: ParentNode) {
  root.querySelectorAll<HTMLButtonElement>('.sound-toggle').forEach((btn) =>
    btn.addEventListener('click', () => {
      muted = !muted
      setMuted(muted)
      if (muted) void ctx?.suspend()
      document.querySelectorAll<HTMLButtonElement>('.sound-toggle').forEach((b) => {
        b.innerHTML = icon()
        b.setAttribute('aria-pressed', String(muted))
        b.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound')
        b.title = muted ? 'Sound off' : 'Sound on'
      })
      sfx.click()
    }),
  )
}

/**
 * Menu click blips for every ordinary button. In-game answer controls are skipped:
 * they get their own sounds from the game screen.
 */
export function installClickSounds(root: HTMLElement) {
  root.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button')
    if (!btn || btn.disabled || btn.matches('.sound-toggle, .option, .compare-card, .lockin, .next, .play-daily, [type="submit"]')) return
    sfx.click()
  })
}
