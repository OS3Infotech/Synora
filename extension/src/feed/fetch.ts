/**
 * Reading a source's latest posts, never with the user's cookies and never as another browser. The
 * parsers here are those of the Synora app, in lib/watch/sites; those of own.ts are the extension's.
 */
import { blogRssUrl, discoverRssFeedUrl, parseBlogFeed } from '@/lib/watch/sites/blog'
import { blueskyFeedUrl, parseBlueskyFeed } from '@/lib/watch/sites/bluesky'
import {
  mastodonLookupUrl,
  mastodonStatusesUrl,
  mastodonWebFingerUrl,
  parseMastodonStatuses,
  parseMastodonWebFinger,
} from '@/lib/watch/sites/mastodon'
import { decodeEntities } from '@/lib/watch/html'
import { splitMastodonHandle } from '@/lib/watch/target'
import type { WatchMedia } from '@/lib/watch/types'
import { safeUrl, type FeedTarget } from '../shared/links'
import { isOwnSite, type FeedResult, type SharedSite } from '../shared/types'
import { readOwn } from './own'
import { FEED_TYPES, FeedError, looksLikeFeed, plainArticles, read, readJson } from './read'

export { FeedError, looksLikeFeed }

const NAMED: Record<string, string> = {
  nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', eacute: 'é', euro: '€', pound: '£',
}

export const cleanText = (text: string) =>
  text
    .replace(/&([a-z]+);/gi, (whole, name: string) => NAMED[name.toLowerCase()] ?? whole)
    .replace(/[ \t\u00a0]+/g, ' ')
    .trim()

const cleanMedia = (media: WatchMedia[] | undefined, base: string) =>
  media?.flatMap((item) => {
    const url = safeUrl(item.url, base)
    return url ? [{ ...item, url, thumb: safeUrl(item.thumb, base) }] : []
  })

/** What a parser gave, with every address checked and made whole: a feed can put anything in one. */
function clean(result: FeedResult, base: string, startedAt: number): FeedResult {
  let undated = 0
  return {
    ...result,
    info: {
      name: result.info.name ? cleanText(decodeEntities(result.info.name)) : undefined,
      avatar: safeUrl(result.info.avatar, base),
      url: safeUrl(result.info.url, base),
    },
    posts: result.posts.flatMap((post) => {
      const url = safeUrl(post.url, base)
      if (!url) return []
      // The parser gives a post without a date the time of the check. They keep the order of the feed.
      const hasDate = post.createdAtMs < startedAt || post.createdAtMs > Date.now()
      const createdAtMs = hasDate ? post.createdAtMs : startedAt - undated++
      const quoteUrl = post.quote && safeUrl(post.quote.url, base)
      const discussionUrl = safeUrl(post.discussion?.url, base)
      return [
        {
          ...post,
          url,
          text: cleanText(post.text),
          image: safeUrl(post.image, base),
          link: safeUrl(post.link, base),
          media: cleanMedia(post.media, base),
          quote: post.quote && quoteUrl ? { ...post.quote, url: quoteUrl, media: cleanMedia(post.quote.media, base) } : undefined,
          by: post.by && cleanText(post.by),
          discussion: discussionUrl && post.discussion ? { ...post.discussion, url: discussionUrl } : undefined,
          comments: post.comments?.map(({ by, text }) => ({ by, text: cleanText(text) })),
          createdAtMs,
          // Told either way: a date can come later.
          undated: hasDate ? undefined : true,
        },
      ]
    }),
  }
}

async function readFeed(target: { site: SharedSite; handle: string }, startedAt: number): Promise<FeedResult> {
  const url = blogRssUrl(target.site, target.handle).replace(/^http:/i, 'https:')
  const answer = await read(url, FEED_TYPES)
  if (!looksLikeFeed(answer.text)) throw new FeedError('no-feed')
  return clean(parseBlogFeed(plainArticles(answer.text), target.site, target.handle), answer.url, startedAt)
}

/** The parsers of the app leave out how many like a post, so it is added by the post's id. */
const withLikes = (result: FeedResult, likes: [id: unknown, count: unknown][]): FeedResult => {
  const byId = new Map(likes.filter((item): item is [string, number] => typeof item[1] === 'number'))
  return { ...result, posts: result.posts.map((post) => ({ ...post, score: byId.get(post.id) })) }
}

async function readMastodon(handle: string, startedAt: number): Promise<FeedResult> {
  const { host } = splitMastodonHandle(handle)
  const lookUp = async (server: string) => {
    const account = await readJson(mastodonLookupUrl(handle, server))
    if (!account?.id) throw new FeedError('not-found')
    return account
  }
  let server = host
  let account
  try {
    account = await lookUp(server)
  } catch (error) {
    if (!(error instanceof FeedError) || !['not-found', 'no-feed', 'failed'].includes(error.code)) throw error
    // A handle's domain may only name the server its account is on.
    try {
      server = parseMastodonWebFinger(await readJson(mastodonWebFingerUrl(handle)))
    } catch {
      throw error
    }
    if (server === host) throw error
    account = await lookUp(server)
  }
  const statuses = await readJson(mastodonStatusesUrl(server, account.id))
  if (!Array.isArray(statuses)) throw new FeedError('failed')
  const likes = statuses.map((status) => status?.reblog || status).map((status): [unknown, unknown] => [status?.uri || status?.id, status?.favourites_count])
  return clean(withLikes(parseMastodonStatuses(account, statuses, handle, server), likes), `https://${server}/`, startedAt)
}

export async function fetchSource(target: FeedTarget): Promise<FeedResult> {
  const startedAt = Date.now()
  const { site, handle } = target
  if (isOwnSite(site)) {
    const { base, ...result } = await readOwn({ site, handle })
    return clean(result, base, startedAt)
  }
  if (site === 'mastodon') return readMastodon(handle, startedAt)
  if (site !== 'bluesky') return readFeed({ site, handle }, startedAt)
  const json = await readJson(blueskyFeedUrl(target.handle))
  if (!Array.isArray(json?.feed)) throw new FeedError('not-found')
  const likes = json.feed.map(({ post }: any): [unknown, unknown] => [String(post?.uri).replace(/^at:\/\/|app\.bsky\.feed\.post\//g, ''), post?.likeCount])
  return clean(withLikes(parseBlueskyFeed(json, target.handle), likes), 'https://bsky.app/', startedAt)
}

/** The feed a page says it has, or the page itself when it is one. */
export async function findFeed(url: string): Promise<{ target: FeedTarget; page?: string }> {
  const answer = await read(url, FEED_TYPES)
  if (looksLikeFeed(answer.text)) return { target: { site: 'rss', handle: url } }
  const feed = safeUrl(discoverRssFeedUrl(answer.text, answer.url) ?? undefined)?.replace(/^http:/, 'https:')
  if (!feed) throw new FeedError('no-feed')
  return { target: { site: 'rss', handle: feed }, page: answer.url }
}
