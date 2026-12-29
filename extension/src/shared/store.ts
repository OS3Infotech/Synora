/**
 * The state shared by the home tab, the side panel and the worker, in chrome.storage.local.
 *
 * An account later on needs only this file and posts-db.ts: `readState` gives everything there is to
 * send, `updateState` is the one way in, and `onStateChange` tells when something changed.
 */
import { DEFAULT_SITES } from './sites'
import { DEFAULT_SETTINGS, type State } from './types'

const defaults = (): State => ({ sources: [], accounts: [], status: {}, sites: DEFAULT_SITES, workspaces: [], settings: DEFAULT_SETTINGS })

const KEYS = Object.keys(defaults()) as (keyof State)[]

export async function readState(): Promise<State> {
  const stored = (await chrome.storage.local.get(KEYS)) as Partial<State>
  const state = { ...defaults(), ...stored }
  // A setting added by a newer version has its default until it is chosen.
  return { ...state, settings: { ...DEFAULT_SETTINGS, ...stored.settings } }
}

/** Changes one part of the state. The lock is shared by the pages and the worker, so no change is lost. */
export async function updateState<K extends keyof State>(key: K, change: (value: State[K]) => State[K]): Promise<State[K]> {
  return navigator.locks.request(`synora:${key}`, async () => {
    const next = change((await readState())[key])
    await chrome.storage.local.set({ [key]: next })
    return next
  })
}

export function onStateChange(listener: () => void): () => void {
  const onChanged = (_changes: unknown, area: string) => {
    if (area === 'local' || area === 'session') listener()
  }
  chrome.storage.onChanged.addListener(onChanged)
  return () => chrome.storage.onChanged.removeListener(onChanged)
}

/** Tells the open pages that posts changed: IndexedDB has no event of its own for it. */
export const postsChanged = () => chrome.storage.session.set({ postsVersion: Date.now() + Math.random() })
