/** Checking the sources whose time has come, in the worker. */
import { dueWatchProfiles } from '@/lib/watch/schedule'
import { sourceName, sourceOrigins } from '../shared/links'
import { hasPermission } from '../shared/permissions'
import { counts } from '../shared/popularity'
import { deletePosts, isUnread, lacksScores, listPosts, mergePosts } from '../shared/posts-db'
import { postsChanged, readState, updateState } from '../shared/store'
import type { FeedResult, Source, SourceStatus, StoredPost } from '../shared/types'
import { FeedError, fetchSource } from './fetch'

export const POSTS_PER_SOURCE = 100
const RETRY_AFTER_MS = 60 * 60 * 1000
const GAP_MS = 700
const HOSTS_AT_ONCE = 4
/** Chrome stops a worker's event after five minutes; what is left is checked at the next alarm. */
const RUN_BUDGET_MS = 4 * 60 * 1000

const isFollowed = async (key: string) => (await readState()).sources.some((source) => source.key === key)

const setStatus = (key: string, patch: SourceStatus) =>
  updateState('status', (status) => ({ ...status, [key]: { ...status[key], ...patch } }))

/** Keeps what was read of a source; the posts it had when it was first read are not news. */
export async function keepPosts(source: Source, result: FeedResult): Promise<StoredPost[]> {
  const { sources, status } = await readState()
  // As it is now: its least score can have been changed while it was read.
  const current = sources.find(({ key }) => key === source.key)
  if (!current) return []
  const now = Date.now()
  const fresh = await mergePosts(source.key, result.posts, {
    now,
    initial: !status[source.key]?.lastSuccessAt,
    max: POSTS_PER_SOURCE,
    ranked: result.ranked,
    minScore: current.minScore,
  })
  await setStatus(source.key, {
    ...(result.info.name ? { name: result.info.name } : {}),
    ...(result.info.avatar ? { avatar: result.info.avatar } : {}),
    ...(result.info.url ? { url: result.info.url } : {}),
    lastCheckedAt: now,
    lastSuccessAt: now,
    retryAfter: undefined,
    error: undefined,
    missed: result.missed?.length ? result.missed : undefined,
  })
  // It can be unfollowed while its posts are being written.
  if (!(await isFollowed(source.key))) {
    await deletePosts(source.key)
    await updateState('status', ({ [source.key]: _gone, ...rest }) => rest)
    return []
  }
  return fresh
}

async function checkOne(source: Source): Promise<StoredPost[]> {
  try {
    return await keepPosts(source, await fetchSource(source))
  } catch (error) {
    if (await isFollowed(source.key)) {
      const code = error instanceof FeedError ? error.code : 'failed'
      if (!(error instanceof FeedError)) console.error('Synora could not read', source.key, error)
      const now = Date.now()
      await setStatus(source.key, {
        lastCheckedAt: now,
        error: code,
        retryAfter: code === 'rate-limited' ? now + RETRY_AFTER_MS : undefined,
      })
    }
    return []
  }
}

export async function updateBadge(): Promise<void> {
  const { sources } = await readState()
  const unread = (await listPosts(sources)).filter(isUnread).length
  await chrome.action.setBadgeBackgroundColor({ color: '#0b6e61' })
  await chrome.action.setBadgeTextColor?.({ color: '#ffffff' })
  await chrome.action.setBadgeText({ text: unread > 99 ? '99+' : unread ? String(unread) : '' })
}

async function notify(fresh: StoredPost[], sources: Source[], status: Record<string, SourceStatus>) {
  if (!fresh.length || !(await hasPermission('notifications'))) return
  const names = [...new Set(fresh.map((post) => post.source))].flatMap((key) => {
    const source = sources.find((item) => item.key === key)
    return source ? [sourceName(source, status[key])] : []
  })
  const more = names.length - 3
  await chrome.notifications.create('synora-feed', {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/128.png'),
    title: fresh.length === 1 ? '1 new post' : `${fresh.length} new posts`,
    message: names.slice(0, 3).join(', ') + (more > 0 ? ` and ${more} more` : ''),
  })
}

export interface CheckOptions {
  /** Asked for by hand: checks now, whatever the interval. */
  manual: boolean
  keys?: string[]
}

let running: Promise<unknown> = Promise.resolve()

/** One run at a time; another asked for meanwhile comes after it, and finds little left to do. */
export function checkSources(options: CheckOptions): Promise<{ fresh: number; checked: number }> {
  const next = running.then(() => runCheck(options))
  running = next.catch(() => undefined)
  return next
}

async function runCheck({ manual, keys }: CheckOptions) {
  const { sources, status, settings } = await readState()
  const due = dueWatchProfiles(
    sources.map((source) => ({ ...source, ...pickTimes(status[source.key]) })),
    { manual, keys, now: Date.now(), defaultMinutes: settings.checkIntervalMinutes },
  )
  if (!due.length) return { fresh: 0, checked: 0 }

  // Sources on one host are read one after the other, a few hosts at a time.
  const byHost = new Map<string, Source[]>()
  for (const item of due) {
    const source = sources.find(({ key }) => key === item.key)!
    const host = sourceOrigins(source)[0]
    byHost.set(host, [...(byHost.get(host) ?? []), source])
  }
  const queues = [...byHost.values()]
  const deadline = Date.now() + RUN_BUDGET_MS
  const fresh: StoredPost[] = []
  let checked = 0
  const work = async () => {
    for (let queue = queues.shift(); queue; queue = queues.shift()) {
      for (const [index, source] of queue.entries()) {
        if (Date.now() > deadline) return
        if (index) await new Promise((resolve) => setTimeout(resolve, GAP_MS))
        fresh.push(...(await checkOne(source)))
        checked++
        await postsChanged()
      }
    }
  }
  await Promise.all(Array.from({ length: HOSTS_AT_ONCE }, work))
  await updateBadge()
  if (settings.notify && !manual) await notify(fresh, sources, (await readState()).status)
  return { fresh: fresh.length, checked }
}

/** Has a source show only what reached a score, or everything again. */
export async function setMinScore(key: string, minScore: number | undefined): Promise<void> {
  await updateState('sources', (sources) => sources.map((source) => (source.key === key ? { ...source, minScore: counts(source) ? minScore : undefined } : source)))
  await updateBadge()
  if (minScore && (await lacksScores(key))) await checkSources({ manual: true, keys: [key] })
}

const pickTimes = (status?: SourceStatus) => ({ lastCheckedAt: status?.lastCheckedAt, retryAfter: status?.retryAfter })
