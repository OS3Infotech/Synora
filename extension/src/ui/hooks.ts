import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { hasPermission, type OptionalPermission } from '../shared/permissions'
import { listPosts, listSaved } from '../shared/posts-db'
import { onStateChange, readState } from '../shared/store'
import type { State, StoredPost } from '../shared/types'
import { getTab, readOpenTabs, type OpenTabs } from '../workspace/session'

export interface Data {
  state: State
  posts: StoredPost[]
  saved: StoredPost[]
  openTabs: OpenTabs
}

/** Everything the pages show, read again whenever any of it changes, here or in the worker. */
export function useData(): Data | undefined {
  const [data, setData] = useState<Data>()
  const reading = useRef(0)
  const load = useCallback(async () => {
    const turn = ++reading.current
    const state = await readState()
    const [posts, saved, openTabs] = await Promise.all([listPosts(state.sources.map(({ key }) => key)), listSaved(), readOpenTabs()])
    // A later read is on its way with something newer.
    if (turn === reading.current) setData({ state, posts, saved, openTabs })
  }, [])
  useEffect(() => {
    void load()
    let timer: ReturnType<typeof setTimeout> | undefined
    // A check of many sources tells of each; they are shown together.
    const stop = onStateChange(() => {
      clearTimeout(timer)
      timer = setTimeout(load, 120)
    })
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [load])
  return data
}

export function usePermission(permission: OptionalPermission): boolean {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    const look = () => void hasPermission(permission).then(setHeld)
    look()
    chrome.permissions.onAdded.addListener(look)
    chrome.permissions.onRemoved.addListener(look)
    return () => {
      chrome.permissions.onAdded.removeListener(look)
      chrome.permissions.onRemoved.removeListener(look)
    }
  }, [permission])
  return held
}

export interface OpenTab {
  tabId: number
  windowId: number
  title: string
  url: string
  active: boolean
}

/** The tabs Synora opened; every tab of the window once it may see them. */
export function useOpenNow(data: Data | undefined, windowId: number | undefined, seesTabs: boolean): OpenTab[] {
  const [tabs, setTabs] = useState<OpenTab[]>([])
  const state = data?.state
  const openTabs = data?.openTabs
  useEffect(() => {
    if (!state || !openTabs || windowId === undefined) return
    let gone = false
    const look = async () => {
      const found = seesTabs
        ? (await chrome.tabs.query({ windowId }))
            .filter((tab) => /^https?:/.test(tab.url ?? ''))
            .map((tab) => ({ tabId: tab.id!, windowId: tab.windowId, title: tab.title || tab.url!, url: tab.url!, active: tab.active }))
        : await trackedTabs(state, openTabs)
      if (!gone) setTabs(found)
    }
    const again = () => void look()
    again()
    const events = [chrome.tabs.onActivated, chrome.tabs.onUpdated, chrome.tabs.onRemoved, chrome.tabs.onMoved] as unknown as chrome.events.Event<() => void>[]
    for (const event of events) event.addListener(again)
    return () => {
      gone = true
      for (const event of events) event.removeListener(again)
    }
  }, [state, openTabs, windowId, seesTabs])
  return tabs
}

async function trackedTabs(state: State, open: OpenTabs): Promise<OpenTab[]> {
  const urls = new Map<number, string>()
  for (const [url, tabId] of Object.entries(open.sites)) urls.set(tabId, url)
  for (const workspace of Object.values(open.workspaces)) for (const { url, tabId } of workspace.tabs) urls.set(tabId, url)
  const titles = new Map([...state.workspaces.flatMap((workspace) => workspace.sites), ...state.sites].map(({ title, url }) => [url, title]))
  const found = await Promise.all(
    [...urls].map(async ([tabId, url]) => {
      const tab = await getTab(tabId)
      return tab ? [{ tabId, windowId: tab.windowId, title: titles.get(url) ?? new URL(url).hostname, url, active: tab.active }] : []
    }),
  )
  return found.flat()
}
