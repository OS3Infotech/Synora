/** Opening sites, posts and workspaces, in the worker. */
import { hostLabel } from '../shared/links'
import { hasPermission } from '../shared/permissions'
import { readState } from '../shared/store'
import type { Area, Workspace } from '../shared/types'
import { MAX_TILES, tileRects } from './layout'
import { getTab, readOpenTabs, updateOpenTabs, type RunningWorkspace } from './session'

type Tab = chrome.tabs.Tab

/** Split View can be opened by an extension from Chrome 155 on. */
export const canSplit = () => typeof chrome.tabs.createSplit === 'function'

const inSplit = (tab: Tab) => tab.splitViewId !== undefined && tab.splitViewId !== -1

async function goTo(tab: Tab) {
  await chrome.tabs.update(tab.id!, { active: true })
  await chrome.windows.update(tab.windowId, { focused: true })
}

/** Opens a page next to a tab, in Split View; undefined when Chrome can't, or the tab already has a neighbour. */
async function openBeside(tab: Tab, url: string, active: boolean): Promise<Tab | undefined> {
  if (!canSplit() || inSplit(tab)) return undefined
  try {
    return await chrome.tabs.create({ url, active, windowId: tab.windowId, pinned: tab.pinned, splitWithTabId: tab.id })
  } catch (error) {
    console.warn('Synora could not open a page side by side', error)
    return undefined
  }
}

/** Whether a tab is still on the site it was opened for. Without permission to see its address, it counts as so. */
const stillOn = (tab: Tab, url: string) => !tab.url || hostLabel(tab.url) === hostLabel(url)

export interface OpenSiteOptions {
  windowId: number
  /** The tab to open it next to. */
  besideTabId?: number
  /** Opens another one even when it is open already. */
  again?: boolean
}

export type OpenedAs = 'existing' | 'beside' | 'tab'

export async function openSite(url: string, { windowId, besideTabId, again }: OpenSiteOptions): Promise<OpenedAs> {
  if (besideTabId !== undefined) {
    const neighbour = await getTab(besideTabId)
    const tab = neighbour && (await openBeside(neighbour, url, true))
    if (tab) return 'beside'
  }
  if (!again) {
    const open = await readOpenTabs()
    const candidates = [open.sites[url], ...Object.values(open.workspaces).flatMap((item) => item.tabs.filter((t) => t.url === url).map((t) => t.tabId))]
    for (const tabId of candidates) {
      const tab = await getTab(tabId)
      if (tab && stillOn(tab, url)) {
        await goTo(tab)
        return 'existing'
      }
    }
  }
  const tab = await chrome.tabs.create({ url, windowId, active: true })
  await updateOpenTabs((open) => ({ ...open, sites: { ...open.sites, [url]: tab.id! } }))
  return 'tab'
}

/**
 * Opens a post where the last one was, so that reading does not pile up tabs: beside the feed where
 * Chrome has Split View, or else in one tab kept for reading.
 */
export async function openPost(url: string, { windowId, homeTabId }: { windowId: number; homeTabId?: number }): Promise<void> {
  const { settings } = await readState()
  if (settings.openPosts === 'new-tab') {
    await chrome.tabs.create({ url, windowId })
    return
  }
  const home = settings.openPosts === 'beside' ? await getTab(homeTabId) : undefined
  const reading = await getTab((await readOpenTabs()).readingTab)
  // Beside the feed, the feed keeps the keyboard; elsewhere the post comes to the front.
  if (home && reading && inSplit(home) && home.splitViewId === reading.splitViewId) {
    await chrome.tabs.update(reading.id!, { url })
    return
  }
  const beside = home && (await openBeside(home, url, false))
  if (!beside && reading) {
    await chrome.tabs.update(reading.id!, { url })
    await goTo(reading)
    return
  }
  const tab = beside ?? (await chrome.tabs.create({ url, windowId, active: true }))
  await updateOpenTabs((open) => ({ ...open, readingTab: tab.id }))
}

export interface OpenWorkspaceOptions {
  windowId: number
  /** The part of the screen windows can be put in. */
  area: Area
}

/** 'fallback' when Split View was asked for and this Chrome does not have it. */
export type WorkspaceOpened = { as: 'split' | 'tiles' | 'tabs'; fallback: boolean; alreadyOpen: boolean }

export async function openWorkspace(workspace: Workspace, options: OpenWorkspaceOptions): Promise<WorkspaceOpened> {
  const fallback = workspace.layout === 'split' && !canSplit()
  const wanted = fallback ? 'tiles' : workspace.layout
  const as = wanted === 'tiles' && workspace.sites.length > MAX_TILES ? 'tabs' : wanted

  const running = (await readOpenTabs()).workspaces[workspace.id]
  const alive = new Map<string, Tab>()
  if (running && running.layout === as) {
    for (const { url, tabId } of running.tabs) {
      const tab = await getTab(tabId)
      if (tab) alive.set(url, tab)
    }
  }
  const missing = workspace.sites.filter((site) => !alive.has(site.url))
  const next = as === 'tiles' ? await openTiles(workspace, alive, options) : await openTabs(workspace, alive, options, as === 'split')
  await updateOpenTabs((open) => ({ ...open, workspaces: { ...open.workspaces, [workspace.id]: { ...next, layout: as } } }))
  return { as, fallback, alreadyOpen: !missing.length }
}

async function openTiles(workspace: Workspace, alive: Map<string, Tab>, { area }: OpenWorkspaceOptions): Promise<Omit<RunningWorkspace, 'layout'>> {
  const rects = tileRects(workspace.sites.length, area)
  const tabs: RunningWorkspace['tabs'] = []
  for (const [index, { url }] of workspace.sites.entries()) {
    const tab = alive.get(url)
    if (tab) {
      // Brought back to its place: it may have been moved, or put behind another window.
      await chrome.windows.update(tab.windowId, { state: 'normal' })
      await chrome.windows.update(tab.windowId, { ...rects[index], focused: true })
      tabs.push({ url, tabId: tab.id! })
      continue
    }
    // A popup window has an address bar but no tab strip, so more of the site shows.
    const window = await chrome.windows.create({ url, type: 'popup', focused: true, ...rects[index] })
    const tabId = window?.tabs?.[0]?.id
    if (tabId !== undefined) tabs.push({ url, tabId })
  }
  return { tabs }
}

async function openTabs(
  workspace: Workspace,
  alive: Map<string, Tab>,
  { windowId }: OpenWorkspaceOptions,
  split: boolean,
): Promise<Omit<RunningWorkspace, 'layout'>> {
  // What is left of it stays in the window it is in.
  const home = [...alive.values()][0]?.windowId ?? windowId
  const tabs: RunningWorkspace['tabs'] = []
  for (const { url } of workspace.sites) {
    const tab = alive.get(url) ?? (await chrome.tabs.create({ url, windowId: home, active: false }))
    tabs.push({ url, tabId: tab.id! })
  }
  const ids = tabs.map((tab) => tab.tabId)
  const created = tabs.filter((tab) => !alive.has(tab.url)).map((tab) => tab.tabId)
  let groupId = [...alive.values()].find((tab) => tab.groupId !== undefined && tab.groupId !== -1)?.groupId
  if (created.length) {
    groupId = await chrome.tabs.group(
      groupId === undefined
        ? { tabIds: ids as [number, ...number[]], createProperties: { windowId: home } }
        : { tabIds: created as [number, ...number[]], groupId },
    )
  }
  if (split) await pairUp(ids)
  if (groupId !== undefined) await nameAndFold(workspace, groupId, home)
  const first = await getTab(ids[0])
  if (first) await goTo(first)
  return { tabs, groupId }
}

/** Puts the tabs in Split View two by two. A pair Chrome turns down stays as two tabs of the group. */
async function pairUp(ids: number[]) {
  for (let index = 0; index + 1 < ids.length; index += 2) {
    const [left, right] = await Promise.all([getTab(ids[index]), getTab(ids[index + 1])])
    if (!left || !right || inSplit(left) || inSplit(right)) continue
    try {
      // Only neighbours can be paired. Moving a tab to the right of its left one closes the gap it leaves.
      if (right.index !== left.index + 1) {
        await chrome.tabs.move(right.id!, { index: right.index > left.index ? left.index + 1 : left.index })
      }
      await chrome.tabs.createSplit([left.id!, right.id!])
    } catch (error) {
      console.warn('Synora could not pair two tabs', error)
    }
  }
}

/** Shows this workspace's group and folds the others, so one set of sites is in the tab strip at a time. */
async function nameAndFold(workspace: Workspace, groupId: number, windowId: number) {
  if (!(await hasPermission('tabGroups'))) return
  try {
    await chrome.tabGroups.update(groupId, { title: workspace.name, color: 'cyan', collapsed: false })
    const { workspaces } = await readOpenTabs()
    const others = new Set(Object.entries(workspaces).flatMap(([id, item]) => (id !== workspace.id && item.groupId !== undefined ? [item.groupId] : [])))
    for (const group of await chrome.tabGroups.query({ windowId })) {
      if (others.has(group.id)) await chrome.tabGroups.update(group.id, { collapsed: true })
    }
  } catch (error) {
    console.warn('Synora could not name or fold a tab group', error)
  }
}

/** Closes every tab a workspace opened. */
export async function closeWorkspace(id: string): Promise<void> {
  const running = (await readOpenTabs()).workspaces[id]
  if (!running) return
  const alive = (await Promise.all(running.tabs.map((tab) => getTab(tab.tabId)))).filter((tab): tab is Tab => Boolean(tab))
  await chrome.tabs.remove(alive.map((tab) => tab.id!))
  await updateOpenTabs((open) => {
    const { [id]: _closed, ...workspaces } = open.workspaces
    return { ...open, workspaces }
  })
}

const HOME_PAGE = 'home.html'

/** Goes to the home tab, opening it when there is none; pinned, so it is always the first tab. */
export async function openHome(windowId?: number): Promise<void> {
  const url = chrome.runtime.getURL(HOME_PAGE)
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] })
  const context = contexts.find((item) => item.windowId === windowId) ?? contexts[0]
  const tab = context && (await getTab(context.tabId))
  if (tab) await goTo(tab)
  else await chrome.tabs.create({ url, pinned: true, ...(windowId === undefined ? {} : { windowId }) })
}
