/** The colours someone chose, set on the page before it is drawn. The state keeps them; this only remembers the last. */
import type { Accent, Look, Settings } from '../shared/types'

export const LOOKS: Record<Look, string> = { system: 'Same as the computer', light: 'Light', dark: 'Dark' }
export const ACCENTS: Record<Accent, string> = { mint: 'Mint', ocean: 'Ocean', violet: 'Violet', sunset: 'Sunset' }

const REMEMBERED = 'synora-look'

const set = (look: string, accent: string) => {
  const page = document.documentElement
  page.dataset.look = look
  page.dataset.accent = accent
}

export function wear({ look, accent }: Settings) {
  set(look, accent)
  try {
    localStorage.setItem(REMEMBERED, `${look} ${accent}`)
  } catch {
    // Without it the page only takes on its colours a moment later.
  }
}

/** Called first thing, so that a page does not flash in other colours. */
export function wearRemembered() {
  try {
    const [look, accent] = (localStorage.getItem(REMEMBERED) ?? '').split(' ')
    if (Object.hasOwn(LOOKS, look) && Object.hasOwn(ACCENTS, accent)) set(look, accent)
  } catch {
    // As above.
  }
}
