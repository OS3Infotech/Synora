/**
 * Enough of Chrome's extension API to run the worker and the pages without a browser. Tabs, groups and
 * Split View follow the rules Chrome documents, and refuse what it refuses. It is not Chrome: how
 * things look, and anything Chrome does differently from its documentation, is not tested by it.
 */
type Listener = (...args: any[]) => any

const event = () => {
  const listeners = new Set<Listener>()
  return {
    addListener: (listener: Listener) => void listeners.add(listener),
    removeListener: (listener: Listener) => void listeners.delete(listener),
    fire: (...args: any[]) => [...listeners].map((listener) => listener(...args)),
  }
}

interface Tab {
  id: number
  windowId: number
  url: string
  active: boolean
  pinned: boolean
  groupId: number
  splitViewId: number
}

export interface Options {
  /** Whether this Chrome lets extensions use Split View (155 and later). */
  splitView: boolean
  /** What the user answers when Chrome asks for access. */
  allow: boolean
}

export function fakeChrome(options: Options) {
  let nextId = 1
  const windows = new Map<number, { id: number; tabs: Tab[]; type: string; focused: boolean; bounds?: object }>()
  const groups = new Map<number, { id: number; windowId: number; title?: string; collapsed: boolean }>()
  const held = { permissions: new Set(['alarms', 'sidePanel', 'storage']), origins: new Set<string>() }
  const prompts: { permissions?: string[]; origins?: string[] }[] = []
  const badge = { text: '' }
  const notes: any[] = []
  const alarms = new Map<string, any>()
  const events = {
    message: event(), installed: event(), startup: event(), alarm: event(), command: event(), removed: event(), activated: event(),
    updated: event(), moved: event(), changed: event(), added: event(), taken: event(), clicked: event(),
  }

  const area = (name: string) => {
    let data: Record<string, unknown> = {}
    return {
      get: async (keys: string | string[]) => structuredClone(Object.fromEntries([keys].flat().filter((key) => key in data).map((key) => [key, data[key]]))),
      set: async (values: Record<string, unknown>) => {
        // Chrome keeps JSON: what is undefined is not there.
        data = { ...data, ...JSON.parse(JSON.stringify(values)) }
        events.changed.fire(Object.fromEntries(Object.keys(values).map((key) => [key, {}])), name)
      },
    }
  }

  const allTabs = () => [...windows.values()].flatMap(({ tabs }) => tabs)
  const find = (id: number) => {
    const tab = allTabs().find((item) => item.id === id)
    if (!tab) throw new Error(`No tab with id: ${id}.`)
    return tab
  }
  const seen = (tab: Tab) => {
    const { url, ...rest } = tab
    return { ...rest, index: windows.get(tab.windowId)!.tabs.indexOf(tab), ...(held.permissions.has('tabs') ? { url, title: `Title of ${url}` } : {}) }
  }
  const activate = (tab: Tab) => {
    for (const other of windows.get(tab.windowId)!.tabs) other.active = other === tab
    events.activated.fire({ tabId: tab.id, windowId: tab.windowId })
  }
  const newWindow = (type = 'normal', bounds?: object) => {
    const window = { id: nextId++, tabs: [] as Tab[], type, focused: true, bounds }
    windows.set(window.id, window)
    return window
  }
  const makeSplit = (left: Tab, right: Tab) => {
    const { tabs } = windows.get(left.windowId)!
    if (left.windowId !== right.windowId || Math.abs(tabs.indexOf(left) - tabs.indexOf(right)) !== 1) throw new Error('Tabs must be adjacent.')
    if (left.splitViewId !== -1 || right.splitViewId !== -1) throw new Error('A tab is already in a split view.')
    if (left.pinned !== right.pinned || left.groupId !== right.groupId) throw new Error('Tabs must have the same pinned and group state.')
    left.splitViewId = right.splitViewId = nextId++
    return left.splitViewId
  }

  const tabs: any = {
    get: async (id: number) => seen(find(id)),
    getCurrent: async () => undefined,
    query: async ({ windowId, active, currentWindow }: any) =>
      allTabs()
        .filter((tab) => (windowId === undefined || tab.windowId === windowId) && (active === undefined || tab.active === active) && (!currentWindow || tab.windowId === [...windows.keys()][0]))
        .map(seen),
    create: async ({ url, windowId, active = true, pinned = false, splitWithTabId }: any) => {
      const window = windows.get(windowId ?? [...windows.keys()][0])!
      const tab: Tab = { id: nextId++, windowId: window.id, url, active: false, pinned, groupId: -1, splitViewId: -1 }
      if (splitWithTabId !== undefined) {
        if (!options.splitView) throw new Error("Unexpected property: 'splitWithTabId'.")
        const neighbour = find(splitWithTabId)
        window.tabs.splice(window.tabs.indexOf(neighbour) + 1, 0, tab)
        tab.groupId = neighbour.groupId
        makeSplit(neighbour, tab)
      } else window.tabs.splice(pinned ? window.tabs.filter((item) => item.pinned).length : window.tabs.length, 0, tab)
      if (active) activate(tab)
      return seen(tab)
    },
    update: async (id: number, { url, active }: any) => {
      const tab = find(id)
      if (url) tab.url = url
      if (active) activate(tab)
      return seen(tab)
    },
    move: async (id: number, { index }: any) => {
      const tab = find(id)
      const list = windows.get(tab.windowId)!.tabs
      list.splice(list.indexOf(tab), 1)
      list.splice(index, 0, tab)
    },
    remove: async (ids: number | number[]) => {
      for (const id of [ids].flat()) {
        const tab = find(id)
        const window = windows.get(tab.windowId)!
        window.tabs.splice(window.tabs.indexOf(tab), 1)
        for (const other of window.tabs) if (other.splitViewId === tab.splitViewId) other.splitViewId = -1
        if (!window.tabs.length) windows.delete(window.id)
        events.removed.fire(id, {})
      }
    },
    group: async ({ tabIds, groupId, createProperties }: any) => {
      const group = groupId === undefined ? { id: nextId++, windowId: createProperties.windowId, collapsed: false } : groups.get(groupId)!
      groups.set(group.id, group)
      const members = tabIds.map(find) as Tab[]
      const list = windows.get(group.windowId)!.tabs
      for (const tab of members) {
        list.splice(list.indexOf(tab), 1)
        const last = list.findLastIndex((item) => item.groupId === group.id)
        list.splice(last === -1 ? list.length : last + 1, 0, tab)
        tab.groupId = group.id
      }
      return group.id
    },
    onRemoved: events.removed, onActivated: events.activated, onUpdated: events.updated, onMoved: events.moved,
  }
  if (options.splitView) {
    tabs.createSplit = async ([left, right]: number[]) => makeSplit(find(left), find(right))
  }

  const chrome: any = {
    tabs,
    windows: {
      getCurrent: async () => ({ id: [...windows.keys()][0] }),
      update: async (id: number, change: any) => Object.assign(windows.get(id)!, { bounds: { ...windows.get(id)!.bounds, ...change } }),
      create: async ({ url, type, focused: _focused, ...bounds }: any) => {
        const window = newWindow(type, bounds)
        const tab = await tabs.create({ url, windowId: window.id })
        return { id: window.id, tabs: [tab] }
      },
    },
    storage: { local: area('local'), session: area('session'), onChanged: events.changed },
    permissions: {
      contains: async ({ permissions = [], origins = [] }: any) =>
        permissions.every((item: string) => held.permissions.has(item)) && origins.every((item: string) => held.origins.has(item) || held.origins.has('https://*/*')),
      request: async (wanted: any) => {
        const isNew = !(await chrome.permissions.contains(wanted))
        if (isNew) prompts.push(wanted)
        if (isNew && !options.allow) return false
        for (const item of wanted.permissions ?? []) held.permissions.add(item)
        for (const item of wanted.origins ?? []) held.origins.add(item)
        give()
        if (isNew) events.added.fire(wanted)
        return true
      },
      remove: async (gone: any) => {
        for (const item of gone.permissions ?? []) held.permissions.delete(item)
        for (const item of gone.origins ?? []) held.origins.delete(item)
        events.taken.fire(gone)
        return true
      },
      onAdded: events.added, onRemoved: events.taken,
    },
    runtime: {
      getURL: (path: string) => `chrome-extension://synora/${path}`,
      getManifest: () => ({ version: '0.1.0' }),
      getContexts: async ({ documentUrls }: any) => allTabs().filter((tab) => documentUrls.includes(tab.url)).map((tab) => ({ tabId: tab.id, windowId: tab.windowId })),
      sendMessage: (message: unknown) => new Promise((resolve) => void events.message.fire(structuredClone(message), {}, resolve)),
      onMessage: events.message, onInstalled: events.installed, onStartup: events.startup,
    },
    action: { setBadgeText: async ({ text }: any) => void (badge.text = text), setBadgeBackgroundColor: async () => {} },
    alarms: { get: async (name: string) => alarms.get(name), create: async (name: string, alarm: any) => void alarms.set(name, alarm), onAlarm: events.alarm },
    sidePanel: { setPanelBehavior: async () => {} },
    commands: { onCommand: events.command },
  }
  // An optional API is not there until it is allowed.
  const give = () => {
    if (held.permissions.has('tabGroups')) {
      chrome.tabGroups ??= {
        update: async (id: number, change: any) => Object.assign(groups.get(id)!, change),
        query: async ({ windowId }: any) => [...groups.values()].filter((group) => group.windowId === windowId),
      }
    }
    if (held.permissions.has('notifications')) chrome.notifications ??= { create: async (_id: string, note: any) => void notes.push(note), onClicked: events.clicked }
  }

  const main = newWindow()
  return { chrome, options, windows, groups, held, prompts, badge, notes, alarms, events, main }
}
