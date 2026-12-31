/** Asking a site for something, never with the user's cookies and never as another browser. */
import { originOf, withTwins } from '../shared/links'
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

export interface Answer {
  url: string
  text: string
}

export async function read(url: string, accept: string): Promise<Answer> {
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

export async function readJson(url: string): Promise<any> {
  const { text } = await read(url, 'application/json')
  try {
    return JSON.parse(text)
  } catch {
    throw new FeedError('no-feed')
  }
}

export const FEED_TYPES = 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5'

export const looksLikeFeed = (text: string) => /<(?:rss|feed|rdf:RDF)\b/i.test(text.slice(0, 5000))

/**
 * In an article a link reads as its words, where the shared parser gives a link's address; and what
 * is not text at all is left out.
 */
export const plainArticles = (xml: string) =>
  xml
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/&lt;(style|script)\b[\s\S]*?&lt;\/\1&gt;/gi, '')
    .replace(/<a\s[^>]*>|<\/a>/gi, '')
    .replace(/&lt;a\s[\s\S]*?&gt;|&lt;\/a&gt;/gi, '')
