/**
 * Bringing sources in, from a settings backup of the Synora or Nora desktop app, from an OPML file of
 * a feed reader or from Synora's own file, and out again.
 *
 * The desktop part follows lib/settings-transfer.ts and lib/watch-transfer.ts, which can't be used
 * here as they are: they write straight to the app's own storage.
 */
import { decodeEntities } from '@/lib/watch/html'
import { getWatchTarget, watchKey, watchProfileUrl, watchSourceLabel } from '@/lib/watch/target'
import { watchSiteLabels, type WatchSite } from '@/lib/watch/types'
import { ACCOUNT_SITES, accountKey, accountOf, accountPage, addAccounts } from './accounts'
import { classifyLink, followWords, makeSource, safeUrl, targetKey, targetPage, type FeedTarget } from './links'
import { tidyMinScore } from './popularity'
import { DEFAULT_SETTINGS, genId, isFeedSite, isOwnSite, type Account, type AccountSite, type SiteLink, type Source, type State, type Workspace, type WorkspaceLayout } from './types'

export const BACKUP_KIND = 'synora-extension'
const DESKTOP_KIND = 'nora-settings'

export interface Imported {
  sources: Source[]
  accounts: Account[]
  sites: Omit<SiteLink, 'id'>[]
  workspaces: Workspace[]
  /** Links Synora could make nothing of. */
  skipped: number
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const text = (value: unknown, max = 200) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined)
const minutes = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 15 ? Math.min(value, 10080) : undefined)

const empty = (): Imported => ({ sources: [], accounts: [], sites: [], workspaces: [], skipped: 0 })

/** A source as a file has it. One of a site the feed does not read becomes a site to open. */
function addWatched(into: Imported, item: unknown) {
  if (isObject(item) && typeof item.site === 'string' && isOwnSite(item.site) && text(item.handle)) {
    const target: FeedTarget = { site: item.site, handle: text(item.handle)! }
    const link = target.site === 'words' ? followWords(target.handle) : classifyLink(targetPage(target))
    // As below: what does not read back as itself was made up.
    if (link?.kind === 'feed' && targetKey(link.target) === targetKey(target)) {
      into.sources.push(makeSource(link.target, { name: text(item.name), topic: text(item.topic, 60), checkIntervalMinutes: minutes(item.checkIntervalMinutes), minScore: tidyMinScore(item.minScore) }))
    } else into.skipped++
    return
  }
  if (!isObject(item) || typeof item.site !== 'string' || !Object.hasOwn(watchSiteLabels, item.site) || !text(item.handle, 2000)) {
    into.skipped++
    return
  }
  const target = { site: item.site as WatchSite, handle: text(item.handle, 2000)! }
  const page = watchProfileUrl(target)
  // A made-up site or handle does not read back as the same source.
  const parsed = safeUrl(page) && getWatchTarget(page)
  const isPlainFeed = target.site === 'rss' && safeUrl(page)
  if (!isPlainFeed && (!parsed || watchKey(parsed) !== watchKey(target))) {
    into.skipped++
    return
  }
  const name = text(item.name)
  if (target.site === 'x' || target.site === 'instagram' || target.site === 'reddit') {
    into.accounts.push({ site: target.site, handle: target.handle, name })
    return
  }
  if (!isFeedSite(target.site)) {
    into.sites.push({ title: `${name ?? watchSourceLabel(target)} · ${watchSiteLabels[target.site]}`, url: page })
    return
  }
  into.sources.push(
    makeSource(
      { site: target.site, handle: target.handle },
      {
        name,
        url: safeUrl(text(item.url, 2000)),
        topic: text(item.topic ?? item.timeline, 60),
        checkIntervalMinutes: minutes(item.checkIntervalMinutes),
        minScore: tidyMinScore(item.minScore),
      },
    ),
  )
}

function addSite(into: Imported, item: unknown) {
  const url = isObject(item) ? safeUrl(text(item.url, 2000)) : undefined
  if (!url) {
    into.skipped++
    return
  }
  into.sites.push({ title: text((item as Record<string, unknown>).title) ?? new URL(url).hostname, url })
}

const LAYOUTS: WorkspaceLayout[] = ['split', 'tiles', 'tabs']

function addAccount(into: Imported, item: unknown) {
  const { site, handle, name, group, list: names } = isObject(item) ? item : {}
  if (typeof site !== 'string' || !Object.hasOwn(ACCOUNT_SITES, site) || !text(handle)) {
    into.skipped++
    return
  }
  const account = { site: site as AccountSite, handle: text(handle)! }
  // A made-up handle does not read back as the same account.
  const page = safeUrl(accountPage(account))
  const read = page && accountOf(page)
  if (read && accountKey(read) === accountKey(account)) into.accounts.push({ ...account, name: text(name), group: text(group, 60), list: text(names, 60) })
  else into.skipped++
}

function addWorkspace(into: Imported, item: unknown) {
  if (!isObject(item) || !text(item.name)) return
  const sites = list(item.sites).flatMap((site) => {
    const url = isObject(site) ? safeUrl(text(site.url, 2000)) : undefined
    return url ? [{ url, title: text((site as Record<string, unknown>).title) ?? new URL(url).hostname }] : []
  })
  const layout = LAYOUTS.find((value) => value === item.layout) ?? 'split'
  if (sites.length) into.workspaces.push({ id: genId(), name: text(item.name, 60)!, layout, sites })
}

const OUTLINE = /<(\/?)outline\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/gi
const ATTRIBUTE = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g

/** The feeds of an OPML file, each with the folder it is in as its topic. */
function readOpml(opml: string): Imported {
  const into = empty()
  const folders: (string | undefined)[] = []
  for (const [, closing, attributes, selfClosing] of opml.matchAll(OUTLINE)) {
    if (closing) {
      folders.pop()
      continue
    }
    const values: Record<string, string> = {}
    for (const [, name, double, single] of attributes.matchAll(ATTRIBUTE)) values[name.toLowerCase()] = decodeEntities(double ?? single ?? '')
    const title = text(values.title) ?? text(values.text)
    const feed = safeUrl(values.xmlurl)
    const page = safeUrl(values.htmlurl)
    if (feed || page) {
      const topic = folders.findLast(Boolean)
      const kind = classifyLink(page ?? feed!)
      if (kind?.kind === 'tab' && kind.account) into.accounts.push({ ...kind.account, name: title })
      else if (kind?.kind === 'tab') into.sites.push({ title: title ? `${title} · ${kind.siteName}` : kind.title, url: kind.url })
      else if (kind?.kind === 'feed' && kind.target.site !== 'rss') into.sources.push(makeSource(kind.target, { name: title, topic }))
      // A feed's address in an OPML file is a feed, whatever it looks like.
      else if (feed) into.sources.push(makeSource({ site: 'rss', handle: feed }, { name: title, topic, url: page }))
      else into.skipped++
    }
    if (!selfClosing) folders.push(feed || page ? undefined : title?.slice(0, 60))
  }
  return into
}

export function readBackup(file: string): Imported {
  if (/<opml\b/i.test(file.slice(0, 2000))) return readOpml(file)
  let data: unknown
  try {
    data = JSON.parse(file)
  } catch {
    throw new Error('This file is not a Synora backup or an OPML file.')
  }
  const into = empty()
  if (!isObject(data) || (data.kind !== DESKTOP_KIND && data.kind !== BACKUP_KIND)) {
    throw new Error('This file is not a Synora backup or an OPML file.')
  }
  if (data.kind === DESKTOP_KIND) {
    if (isObject(data.watch)) for (const item of list(data.watch.profiles)) addWatched(into, item)
    for (const item of list(data.bookmarks)) addSite(into, item)
  } else {
    for (const item of list(data.sources)) addWatched(into, item)
    for (const item of list(data.accounts)) addAccount(into, item)
    for (const item of list(data.sites)) addSite(into, item)
    for (const item of list(data.workspaces)) addWorkspace(into, item)
  }
  if (!into.sources.length && !into.accounts.length && !into.sites.length && !into.workspaces.length) throw new Error('There are no sources, sites or workspaces in this file.')
  return into
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** What there is with what was imported added to it. Nothing here already is changed or taken away. */
export function mergeImport(state: Pick<State, 'sources' | 'accounts' | 'sites' | 'workspaces'>, imported: Imported) {
  const sources = [...state.sources]
  for (const source of imported.sources) if (!sources.some(({ key }) => key === source.key)) sources.push(source)
  const sites = [...state.sites]
  for (const site of imported.sites) if (!sites.some(({ url }) => url === site.url)) sites.push({ ...site, id: genId() })
  const workspaces = [...state.workspaces]
  for (const workspace of imported.workspaces) if (!workspaces.some(({ name }) => sameName(name, workspace.name))) workspaces.push(workspace)
  return { sources, accounts: addAccounts(state.accounts, imported.accounts), sites, workspaces }
}

export function makeBackup({ sources, accounts, sites, workspaces, settings }: State): string {
  const { askedTabGroups: _own, digestFolded: _folded, ...kept } = { ...DEFAULT_SETTINGS, ...settings }
  return JSON.stringify(
    {
      kind: BACKUP_KIND,
      version: 1,
      exportedAt: new Date().toISOString(),
      sources: sources.map(({ key: _key, addedAt: _addedAt, ...source }) => source),
      accounts,
      sites: sites.map(({ title, url }) => ({ title, url })),
      workspaces: workspaces.map(({ name, layout, sites: panes }) => ({ name, layout, sites: panes })),
      settings: kept,
    },
    null,
    2,
  )
}
