/**
 * Reading a source's latest posts. Only feeds and open APIs are read, never with the user's cookies and
 * never as another browser. The parsers are those of the Synora app, in lib/watch/sites.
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
import type { WatchFetchResult, WatchMedia } from '@/lib/watch/types'
import { originOf, safeUrl, withTwins, type FeedTarget } from '../shared/links'
import { hasOrigins } from '../shared/permissions'
import type { SourceError } from '../shared/types'

const TIMEOUT_MS = 20_000
const MAX_FEED_CHARS = 6_000_000

export class FeedError extends Error {
  constructor(
    readonly code: SourceError,
    /** For 'permission': the address Chrome has to let Synora read. */
    readonly origin?: string,
  ) {
    super(code)
  }
}

interface Answer {
  url: string
  text: string
}

async function read(url: string, accept: string): Promise<Answer> {
  let res: Response
  try {
    res = await fetch(url, { credentials: 'omit', cache: 'no-cache', headers: { accept }, signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    // Chrome gives the same error for a site that is down and for one it does not let Synora read.
    const origin = originOf(url)
    if (!(await hasOrigins([origin]))) throw new FeedError('permission', origin)
    // Nor does it tell of a site that sent Synora on to its address with or without www.
    for (const twin of withTwins([origin])) if (!(await hasOrigins([twin]))) throw new FeedError('permission', twin)
    throw new FeedError('unreachable')
  }
  if (res.status === 429 || res.status === 503) throw new FeedError('rate-limited')
  if (res.status === 404 || res.status === 410) throw new FeedError('not-found')
  if (!res.ok) throw new FeedError('failed')
  let text: string
  try {
    text = await res.text()
  } catch {
    throw new FeedError('unreachable')
  }
  if (text.length > MAX_FEED_CHARS) throw new FeedError('failed')
  return { url: res.url || url, text }
}

async function readJson(url: string): Promise<any> {
  const { text } = await read(url, 'application/json')
  try {
    return JSON.parse(text)
  } catch {
    throw new FeedError('no-feed')
  }
}

const FEED_TYPES = 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5'

export const looksLikeFeed = (text: string) => /<(?:rss|feed|rdf:RDF)\b/i.test(text.slice(0, 5000))

/**
 * In an article a link reads as its words, where the shared parser gives a link's address; and what
 * is not text at all is left out.
 */
const plainArticles = (xml: string) =>
  xml
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/&lt;(style|script)\b[\s\S]*?&lt;\/\1&gt;/gi, '')
    .replace(/<a\s[^>]*>|<\/a>/gi, '')
    .replace(/&lt;a\s[\s\S]*?&gt;|&lt;\/a&gt;/gi, '')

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
function clean(result: WatchFetchResult, base: string, startedAt: number): WatchFetchResult {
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
      return [
        {
          ...post,
          url,
          text: cleanText(post.text),
          image: safeUrl(post.image, base),
          link: safeUrl(post.link, base),
          media: cleanMedia(post.media, base),
          quote: post.quote && quoteUrl ? { ...post.quote, url: quoteUrl, media: cleanMedia(post.quote.media, base) } : undefined,
          createdAtMs,
          // Told either way: a date can come later.
          undated: hasDate ? undefined : true,
        },
      ]
    }),
  }
}

async function readFeed(target: FeedTarget, startedAt: number): Promise<WatchFetchResult> {
  const url = blogRssUrl(target.site, target.handle).replace(/^http:/i, 'https:')
  const answer = await read(url, FEED_TYPES)
  if (!looksLikeFeed(answer.text)) throw new FeedError('no-feed')
  return clean(parseBlogFeed(plainArticles(answer.text), target.site, target.handle), answer.url, startedAt)
}

async function readMastodon(handle: string, startedAt: number): Promise<WatchFetchResult> {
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
  return clean(parseMastodonStatuses(account, statuses, handle, server), `https://${server}/`, startedAt)
}

export async function fetchSource(target: FeedTarget): Promise<WatchFetchResult> {
  const startedAt = Date.now()
  if (target.site === 'mastodon') return readMastodon(target.handle, startedAt)
  if (target.site !== 'bluesky') return readFeed(target, startedAt)
  const json = await readJson(blueskyFeedUrl(target.handle))
  if (!Array.isArray(json?.feed)) throw new FeedError('not-found')
  return clean(parseBlueskyFeed(json, target.handle), 'https://bsky.app/', startedAt)
}

/** The feed a page says it has, or the page itself when it is one. */
export async function findFeed(url: string): Promise<{ target: FeedTarget; page?: string }> {
  const answer = await read(url, FEED_TYPES)
  if (looksLikeFeed(answer.text)) return { target: { site: 'rss', handle: url } }
  const feed = safeUrl(discoverRssFeedUrl(answer.text, answer.url) ?? undefined)?.replace(/^http:/, 'https:')
  if (!feed) throw new FeedError('no-feed')
  return { target: { site: 'rss', handle: feed }, page: answer.url }
}
