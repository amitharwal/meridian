// "Save & transfer": progress lives in this browser; a transfer code copies it to
// another device (or backs it up). Restoring merges — it never removes anything.
import type { Nav } from '../app/nav'
import { exportProgress, importProgress } from '../app/storage'
import { GAME_NAME } from '../brand'
import type { Shell } from './shell'

export function openSaveDialog(shell: Shell, nav: Nav) {
  const overlay = shell.overlay
  const code = exportProgress()
  overlay.hidden = false
  overlay.innerHTML = `
    <section class="px-panel save-panel rise" role="dialog" aria-label="Save and transfer">
      <header class="panel-head">
        <h2>Save &amp; transfer</h2>
        <button class="px-icon close" aria-label="Close">✕</button>
      </header>
      <p class="save-note">${GAME_NAME} saves your atlas, streak and daily results in this browser automatically.
        To move them to another device — or keep a backup — copy your transfer code and paste it there.</p>

      <label class="save-label" for="save-code">Your transfer code</label>
      <textarea id="save-code" class="save-code" readonly rows="3">${code}</textarea>
      <button class="px-btn-big copy">Copy code</button>

      <label class="save-label" for="restore-code">Restore from a code</label>
      <textarea id="restore-code" class="save-code" rows="3" placeholder="Paste a code that starts with MRD1."></textarea>
      <button class="px-btn-big alt restore">Restore progress</button>
      <p class="save-status" aria-live="polite"></p>
      <p class="save-fine">Restoring adds to what's here — nothing is removed. Clearing your browser data erases progress, so keep a code somewhere safe.</p>
    </section>`

  const $ = <T extends HTMLElement>(sel: string) => overlay.querySelector<T>(sel)!
  const status = $('.save-status')
  let changed = false
  const close = () => {
    overlay.hidden = true
    overlay.innerHTML = ''
    document.removeEventListener('keydown', onKey)
    if (changed) nav.home() // re-render with the restored progress
  }
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
  document.addEventListener('keydown', onKey)
  $('.close').addEventListener('click', close)

  $('.copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code)
      status.textContent = 'Copied! Paste it on your other device.'
    } catch {
      $<HTMLTextAreaElement>('#save-code').select()
      status.textContent = 'Select the code above and copy it.'
    }
  })
  $('.restore').addEventListener('click', () => {
    const input = $<HTMLTextAreaElement>('#restore-code').value
    if (!input.trim()) return void (status.textContent = 'Paste a transfer code first.')
    try {
      const { addedCountries, addedDailies } = importProgress(input)
      changed = true
      status.textContent =
        addedCountries || addedDailies
          ? `Restored! Added ${addedCountries} ${addedCountries === 1 ? 'country' : 'countries'} and ${addedDailies} daily ${addedDailies === 1 ? 'result' : 'results'}.`
          : 'That code has nothing new — you already have all of it.'
    } catch (err) {
      status.textContent = (err as Error).message
    }
  })
}
