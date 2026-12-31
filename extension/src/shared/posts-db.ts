/** Posts, in IndexedDB. A post is kept once for each source that has it; saved posts are kept apart, for good. */
import { mergeWatchPosts, postKey } from '@/lib/watch/posts'
import type { WatchFetchResult, WatchPost } from '@/lib/watch/types'
import type { FetchedPost, StoredPost } from './types'

const POSTS = 'posts'
const SAVED = 'saved'

let opening: Promise<IDBDatabase> | undefined

const open = () => {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('synora', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(POSTS, { keyPath: ['source', 'key'] }).createIndex('source', 'source')
      request.result.createObjectStore(SAVED, { keyPath: 'key' })
    }
    request.onsuccess = () => {
      // Lets a newer version of the database open instead of waiting for this page to close.
      request.result.onversionchange = () => {
        request.result.close()
        opening = undefined
      }
      resolve(request.result)
    }
    request.onerror = () => {
      opening = undefined
      reject(request.error)
    }
  })
  return opening
}

const asked = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

/** Runs one transaction; its result is given once everything in it is written. */
async function run<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => Promise<T>): Promise<T> {
  const tx = (await open()).transaction([POSTS, SAVED], mode)
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
  const result = await work(tx)
  await done
  return result
}

const ofSource = (tx: IDBTransaction, source: string): Promise<StoredPost[]> =>
  asked(tx.objectStore(POSTS).index('source').getAll(source))

const keyOf = (post: { site: string; id: string }) => postKey(post as Pick<WatchPost, 'site' | 'id'>)

/** Adds what a check found, and tells which posts are news. Read marks stay as they are. */
export const mergePosts = (
  source: string,
  fetched: FetchedPost[],
  options: { now: number; initial: boolean; max: number; /** See FeedResult. */ ranked?: boolean },
): Promise<StoredPost[]> =>
  run('readwrite', async (tx) => {
    const store = tx.objectStore(POSTS)
    const existing = (await ofSource(tx, source)).sort((a, b) => b.createdAtMs - a.createdAtMs)
    // Without a date, a post has the time of the check. It keeps the first one, or it would be new for ever.
    const firstTimes = new Map(existing.map((post) => [post.key, post.createdAtMs]))
    const timed = fetched.map((post) => {
      const first = post.undated ? firstTimes.get(keyOf(post)) : undefined
      return first === undefined ? post : { ...post, createdAtMs: first }
    })
    // It asks nothing of a site's name but whether it is X, and carries along what it does not know.
    const merged = mergeWatchPosts(existing as WatchPost[], timed as WatchFetchResult['posts'], options) as { posts: StoredPost[]; fresh: StoredPost[] }
    let { posts, fresh } = merged
    if (options.ranked && !options.initial) {
      posts = posts.map((post) => (firstTimes.has(post.key) ? post : { ...post, firstSeenAt: options.now }))
      fresh = posts.filter((post) => !firstTimes.has(post.key))
    }
    const kept = new Set(posts.map((post) => post.key))
    for (const post of existing) if (!kept.has(post.key)) store.delete([source, post.key])
    for (const post of posts) store.put({ ...post, source })
    return fresh.map((post) => ({ ...post, source }))
  })

/** Every post of these sources, newest first; one that two of them share comes once. */
export const listPosts = (sources: string[]): Promise<StoredPost[]> =>
  run('readonly', async (tx) => {
    const wanted = new Set(sources)
    const all: StoredPost[] = await asked(tx.objectStore(POSTS).getAll())
    const byKey = new Map<string, StoredPost>()
    for (const post of all) if (wanted.has(post.source) && !byKey.has(post.key)) byKey.set(post.key, post)
    return [...byKey.values()].sort((a, b) => b.createdAtMs - a.createdAtMs)
  })

export const isUnread = (post: StoredPost) => post.firstSeenAt > 0 && !post.read

/** Marks posts read, in every source that has them; all unread ones when no keys are given. */
export const markRead = (keys?: string[]): Promise<void> =>
  run('readwrite', async (tx) => {
    const wanted = keys && new Set(keys)
    const store = tx.objectStore(POSTS)
    const all: StoredPost[] = await asked(store.getAll())
    for (const post of all) if (isUnread(post) && (!wanted || wanted.has(post.key))) store.put({ ...post, read: true })
  })

export const deletePosts = (source: string): Promise<void> =>
  run('readwrite', async (tx) => {
    for (const post of await ofSource(tx, source)) tx.objectStore(POSTS).delete([source, post.key])
  })

export const postsCount = (source: string): Promise<number> =>
  run('readonly', (tx) => asked(tx.objectStore(POSTS).index('source').count(source)))

export const listSaved = (): Promise<StoredPost[]> =>
  run('readonly', async (tx) => {
    const saved: StoredPost[] = await asked(tx.objectStore(SAVED).getAll())
    return saved.sort((a, b) => b.createdAtMs - a.createdAtMs)
  })

export const setSaved = (post: StoredPost, saved: boolean): Promise<void> =>
  run('readwrite', async (tx) => {
    if (saved) tx.objectStore(SAVED).put(post)
    else tx.objectStore(SAVED).delete(post.key)
  })
