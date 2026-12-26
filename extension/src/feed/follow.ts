/** Following a pasted link, in the worker: it is read first, and followed only when it has posts to show. */
import { sourceOrigins, type FeedTarget, type LinkKind, makeSource } from '../shared/links'
import { missingOrigins } from '../shared/permissions'
import { deletePosts, postsCount } from '../shared/posts-db'
import { postsChanged, readState, updateState } from '../shared/store'
import type { Source, SourceError } from '../shared/types'
import { keepPosts, updateBadge } from './check'
import { FeedError, fetchSource, findFeed } from './fetch'

export type FollowResult =
  | { ok: true; key: string; already: boolean; posts: number }
  | { ok: false; error: SourceError; /** Chrome has to allow this address first. */ origin?: string }

type Followable = Extract<LinkKind, { kind: 'feed' | 'lookup' }>

async function resolveTarget(link: Followable): Promise<{ target: FeedTarget; page?: string }> {
  if (link.kind === 'lookup') return findFeed(link.url)
  return { target: link.target }
}

export async function follow(link: Followable, extra: Partial<Pick<Source, 'name' | 'topic'>> = {}): Promise<FollowResult> {
  try {
    let { target, page } = await resolveTarget(link)
    const existing = () => readState().then(({ sources }) => sources.find((source) => source.key === makeSource(target).key))
    let source = await existing()
    if (source) return { ok: true, key: source.key, already: true, posts: await postsCount(source.key) }

    // The feed a page points to can be on another host than the page.
    const [origin] = await missingOrigins(sourceOrigins(target))
    if (origin) return { ok: false, error: 'permission', origin }

    let result
    try {
      result = await fetchSource(target)
    } catch (error) {
      // example.com/@name is a Mastodon profile on some hosts and a blog on others, and a page named
      // /feed is not always one. Either can still point to a feed.
      if (link.kind !== 'feed' || !['mastodon', 'rss'].includes(link.target.site) || !(error instanceof FeedError)) throw error
      if (!['no-feed', 'not-found', 'failed'].includes(error.code)) throw error
      ;({ target, page } = await findFeed(link.pasted).catch(() => Promise.reject(error)))
      result = await fetchSource(target)
    }
    source = makeSource(target, { ...extra, ...(page ? { url: page } : {}) })
    const added = source
    await updateState('sources', (sources) => (sources.some(({ key }) => key === added.key) ? sources : [...sources, added]))
    await keepPosts(added, result)
    await postsChanged()
    await updateBadge()
    return { ok: true, key: added.key, already: false, posts: result.posts.length }
  } catch (error) {
    if (error instanceof FeedError) return { ok: false, error: error.code, origin: error.origin }
    console.error('Synora could not follow a link', error)
    return { ok: false, error: 'failed' }
  }
}

export async function unfollow(key: string): Promise<void> {
  await updateState('sources', (sources) => sources.filter((source) => source.key !== key))
  await updateState('status', ({ [key]: _gone, ...rest }) => rest)
  await deletePosts(key)
  await postsChanged()
  await updateBadge()
}
