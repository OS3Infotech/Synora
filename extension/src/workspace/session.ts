/**
 * Which tabs Synora opened for what, until Chrome closes. It lets a second click go back to a site
 * that is already open instead of opening it again, without the permission to read every tab.
 */
import type { WorkspaceLayout } from '../shared/types'

export interface RunningWorkspace {
  layout: WorkspaceLayout
  /** For each site of the workspace, its address and its tab. */
  tabs: { url: string; tabId: number }[]
  groupId?: number
}

export interface OpenTabs {
  sites: Record<string, number>
  workspaces: Record<string, RunningWorkspace>
  readingTab?: number
}

const EMPTY: OpenTabs = { sites: {}, workspaces: {} }

export async function readOpenTabs(): Promise<OpenTabs> {
  const { openTabs } = (await chrome.storage.session.get('openTabs')) as { openTabs?: OpenTabs }
  return openTabs ?? EMPTY
}

export const updateOpenTabs = (change: (tabs: OpenTabs) => OpenTabs): Promise<void> =>
  navigator.locks.request('synora:openTabs', async () => {
    await chrome.storage.session.set({ openTabs: change(await readOpenTabs()) })
  })

export const forgetTab = (tabId: number) =>
  updateOpenTabs((open) => ({
    sites: Object.fromEntries(Object.entries(open.sites).filter(([, id]) => id !== tabId)),
    workspaces: Object.fromEntries(
      Object.entries(open.workspaces).flatMap(([id, workspace]) => {
        const tabs = workspace.tabs.filter((tab) => tab.tabId !== tabId)
        return tabs.length ? [[id, { ...workspace, tabs }]] : []
      }),
    ),
    readingTab: open.readingTab === tabId ? undefined : open.readingTab,
  }))

export const getTab = (tabId: number | undefined) =>
  tabId === undefined ? Promise.resolve(undefined) : chrome.tabs.get(tabId).catch(() => undefined)
