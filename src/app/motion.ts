/**
 * Should animations be skipped? Follows the in-game setting (stored on <html data-motion>
 * by ui/settings.ts) and, on 'auto', the device's reduced-motion preference.
 */
export function reducedMotion(): boolean {
  const pref = document.documentElement.dataset.motion
  if (pref === 'reduce') return true
  if (pref === 'full') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
