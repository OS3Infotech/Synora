/** The sources that only the extension has: what they are called, where their pages are, and what Chrome has to allow. */
import type { OwnSite } from './types'

export interface OwnTarget {
  site: OwnSite
  handle: string
}

export const OWN_SITE_LABELS: Record<OwnSite | 'news', string> = {
  words: 'Followed words',
  news: 'News',
  hackernews: 'Hacker News',
  github: 'GitHub',
  telegram: 'Telegram',
}

const MOST_CHARS = 100

/** The words as they are followed, or undefined when there is nothing in them to look for. */
export function tidyWords(input: string): string | undefined {
  const words = input.replace(/[“”„«»]/g, '"').replace(/\s+/g, ' ').trim().slice(0, MOST_CHARS).trim()
  // Quotes around all of it are what a phrase gets anyway.
  const bare = /^"[^"]*"$/.test(words) ? words.slice(1, -1).trim() : words
  return /[\p{L}\p{N}]/u.test(bare) ? bare : undefined
}

/** How the words are asked for: several as one phrase, unless they come with quotes of their own. */
export const askedWords = (words: string) => (/\s/.test(words) && !words.includes('"') ? `"${words}"` : words)

/** The lists of Hacker News, by the page each is on. */
const HACKER_NEWS_LISTS: Record<string, { name: string; path: string }> = {
  top: { name: 'Hacker News', path: '' },
  best: { name: 'Hacker News: best', path: 'best' },
  show: { name: 'Show HN', path: 'show' },
  ask: { name: 'Ask HN', path: 'ask' },
}

const HACKER_NEWS_PATHS = new Map([['', 'top'], ['news', 'top'], ['best', 'best'], ['show', 'show'], ['ask', 'ask']])

/** First parts of an address on GitHub that are not somebody's name. */
const NOT_AN_OWNER = new Set(
  (
    'about account apps codespaces collections contact customer-stories dashboard enterprise events explore features issues login ' +
    'marketplace new notifications organizations orgs pricing pulls readme resources search security sessions settings site solutions ' +
    'sponsors stars team topics trending users'
  ).split(' '),
)

const PERIODS: Record<string, string> = { weekly: 'this week', monthly: 'this month' }

/** A handle of GitHub is owner/repo, for its releases, or trending, with a language and a time if they were chosen. */
export const isTrending = (handle: string) => /^trending(?:[/?]|$)/.test(handle)

/** First parts of an address on Telegram that are not a channel. */
const NOT_A_CHANNEL = new Set(
  'addemoji addlist addstickers addtheme bg boost confirmphone contact giftcode invoice joinchat login nft proxy setlanguage share socks'.split(' '),
)

export const isTelegramHost = (host: string) => /^(?:t|telegram)\.me$|^telegram\.dog$/.test(host)

/** The source a link is to, when it is one of these. */
export function ownTarget(link: string): OwnTarget | undefined {
  const url = new URL(link)
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const parts = url.pathname.split('/').filter(Boolean)
  if (host === 'news.ycombinator.com') {
    const list = parts.length < 2 && !url.search ? HACKER_NEWS_PATHS.get(parts[0] ?? '') : undefined
    return list ? { site: 'hackernews', handle: list } : undefined
  }
  if (host === 'github.com') {
    if (parts[0] === 'trending') {
      // A language as GitHub writes it in an address: python, c++ as c%2B%2B.
      if (parts.length > 2 || parts[1] === 'developers' || !/^(?:[\w.+#-]|%2b|%23|%20)*$/i.test(parts[1] ?? '')) return undefined
      const since = url.searchParams.get('since') ?? ''
      return { site: 'github', handle: ['trending', ...parts.slice(1)].join('/').toLowerCase() + (since in PERIODS ? `?since=${since}` : '') }
    }
    const [owner = '', repo = '', page, more] = parts
    const name = repo.replace(/\.git$/, '')
    if (!/^[\w-]+$/.test(owner) || !/^[\w.-]+$/.test(name) || NOT_AN_OWNER.has(owner.toLowerCase())) return undefined
    // Any other page of a repository, such as one file or its commits, is not about its releases.
    if (page && (more ? page !== 'releases' : !['releases', 'releases.atom', 'tags'].includes(page))) return undefined
    return { site: 'github', handle: `${owner}/${name}` }
  }
  if (isTelegramHost(host)) {
    const channel = parts[0] === 's' ? parts[1] : parts[0]
    if (!channel || !/^[a-z]\w{3,31}$/i.test(channel) || NOT_A_CHANNEL.has(channel.toLowerCase())) return undefined
    return { site: 'telegram', handle: channel }
  }
  return undefined
}

export function ownLabel({ site, handle }: OwnTarget): string {
  if (site === 'words') return `“${handle}”`
  if (site === 'hackernews') return HACKER_NEWS_LISTS[handle]?.name ?? 'Hacker News'
  if (site === 'telegram') return `@${handle}`
  if (!isTrending(handle)) return `${handle} releases`
  const [path, since] = handle.split('?since=')
  const language = path.split('/')[1]
  return ['GitHub trending', language && decodeURIComponent(language), PERIODS[since]].filter(Boolean).join(', ')
}

export function ownPage({ site, handle }: OwnTarget): string {
  if (site === 'words') return `https://news.google.com/search?q=${encodeURIComponent(askedWords(handle))}`
  if (site === 'hackernews') return `https://news.ycombinator.com/${HACKER_NEWS_LISTS[handle]?.path ?? ''}`
  if (site === 'telegram') return `https://t.me/s/${handle}`
  return `https://github.com/${handle}${isTrending(handle) ? '' : '/releases'}`
}

const ORIGINS: Record<OwnSite, string[]> = {
  words: ['https://news.google.com/*', 'https://api.bsky.app/*'],
  hackernews: ['https://hacker-news.firebaseio.com/*'],
  github: ['https://github.com/*'],
  telegram: ['https://t.me/*'],
}

export const ownOrigins = ({ site }: OwnTarget) => ORIGINS[site]
