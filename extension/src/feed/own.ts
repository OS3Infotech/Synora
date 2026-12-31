/**
 * Reading what only the extension follows: words in the news and on Bluesky, Hacker News, releases and
 * trending repositories on GitHub, and public channels of Telegram.
 *
 * Google News and GitHub's releases have feeds, and Bluesky and Hacker News have open APIs. GitHub's
 * trending page and Telegram's channels have neither, so their public pages are read, as anyone sees them
 * who is not signed in. What is told of a changed page is that it could not be read, never that it is empty.
 */
import { decodeEntities, htmlToText, metaContent } from '@/lib/watch/html'
import { cleanExcerpt, parseBlogDate, parseBlogFeed, xmlField } from '@/lib/watch/sites/blog'
import { parseBlueskyFeed } from '@/lib/watch/sites/bluesky'
import { hostLabel, safeUrl } from '../shared/links'
import { askedWords, isTrending, ownLabel, ownPage, type OwnTarget } from '../shared/own-sites'
import { amount } from '../shared/popularity'
import type { FeedResult, FetchedPost } from '../shared/types'
import { FEED_TYPES, FeedError, looksLikeFeed, plainArticles, read, readJson } from './read'

/** With the address that the short addresses in it start from. */
type Found = FeedResult & { base: string }

const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0)
const many = (value: number, one: string) => `${value.toLocaleString('en-US')} ${one}${value === 1 ? '' : 's'}`
/** The words of a piece of a page, on one line. */
const plain = (html: string | undefined) => decodeEntities((html ?? '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()

// ---------------------------------------------------------------- Followed words

const NEWS_MOST = 30
const BLUESKY_MOST = 25
const BLUESKY_DAYS = 3

/** Editions of Google News whose name follows from the language of the browser; everyone else gets the one of the US. */
const NEWS_EDITIONS = new Set(
  'en-US en-GB en-IN en-AU en-CA en-IE en-NZ en-SG en-ZA hi-IN ta-IN te-IN bn-IN mr-IN de-DE de-AT de-CH fr-FR fr-CH es-ES it-IT nl-NL pl-PL ja-JP ko-KR tr-TR uk-UA'.split(' '),
)

export function newsUrl(words: string, language = globalThis.navigator?.language): string {
  const edition = NEWS_EDITIONS.has(language) ? language : 'en-US'
  const [lang, country] = edition.split('-')
  const query = new URLSearchParams({
    q: `${askedWords(words)} when:7d`,
    hl: lang === 'en' ? edition : lang,
    gl: country,
    ceid: `${country}:${lang}`,
  })
  return `https://news.google.com/rss/search?${query}`
}

/** The host for searches without an account: Bluesky's other public one, which profiles are read from, turns them down. */
export function blueskySearchUrl(words: string, now = Date.now()): string {
  const query = new URLSearchParams({
    q: askedWords(words),
    sort: 'top',
    since: new Date(now - BLUESKY_DAYS * 86_400_000).toISOString(),
    limit: String(BLUESKY_MOST),
  })
  return `https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?${query}`
}

export function parseNews(xml: string, words: string): FetchedPost[] {
  const posts: FetchedPost[] = []
  const titles = new Set<string>()
  for (const [, item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const url = (xmlField(item, 'link') ?? '').trim()
    const by = plain(xmlField(item, 'source'))
    const full = plain(xmlField(item, 'title'))
    // A headline comes as “Headline - Publisher”.
    const title = by && full.endsWith(` - ${by}`) ? full.slice(0, -by.length - 3).trim() : full
    // The same report is in many papers under one headline; once is enough.
    if (!url || !title || titles.has(title.toLowerCase())) continue
    titles.add(title.toLowerCase())
    posts.push({
      id: (xmlField(item, 'guid') ?? '').trim() || url,
      site: 'news',
      handle: words,
      by: by || undefined,
      url,
      text: title,
      createdAtMs: parseBlogDate(xmlField(item, 'pubDate')) || Date.now(),
    })
    if (posts.length === NEWS_MOST) break
  }
  return posts
}

const NOT_FOR_ALL = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore', '!hide', '!warn', '!no-unauthenticated'])
const isForAll = (thing: any) => !(Array.isArray(thing?.labels) ? thing.labels : []).some((label: any) => NOT_FOR_ALL.has(label?.val))

export function parseBlueskySearch(json: any): FetchedPost[] {
  if (!Array.isArray(json?.posts)) throw new FeedError('failed')
  return json.posts.flatMap((post: any) => {
    // An answer says little without what it answers; and some authors ask not to be shown outside Bluesky.
    if (post?.record?.reply || !isForAll(post) || !isForAll(post?.author)) return []
    const { handle, displayName } = post?.author ?? {}
    const likes = count(post?.likeCount)
    return parseBlueskyFeed({ feed: [{ post }] }, String(handle ?? '')).posts.map((item) => ({
      ...item,
      by: displayName || `@${handle}`,
      facts: likes ? many(likes, 'like') : undefined,
      score: likes,
    }))
  })
}

async function readWords(words: string): Promise<Found> {
  const places = [
    {
      name: 'Google News',
      read: async () => {
        const { text } = await read(newsUrl(words), FEED_TYPES)
        if (!looksLikeFeed(text)) throw new FeedError('no-feed')
        return parseNews(text, words)
      },
    },
    { name: 'Bluesky', read: async () => parseBlueskySearch(await readJson(blueskySearchUrl(words))) },
  ]
  const answers = await Promise.allSettled(places.map((place) => place.read()))
  const failed = answers.flatMap((answer, index) => (answer.status === 'rejected' ? [{ name: places[index].name, error: answer.reason as unknown }] : []))
  const stopped = failed.find(({ error }) => error instanceof FeedError && error.code === 'permission')
  if (stopped) throw stopped.error
  if (failed.length === places.length) throw failed[0].error
  return {
    info: { name: ownLabel({ site: 'words', handle: words }) },
    posts: answers.flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : [])),
    ranked: true,
    missed: failed.map(({ name }) => name),
    base: 'https://news.google.com/',
  }
}

// ---------------------------------------------------------------- Hacker News

const HACKER_NEWS = 'https://hacker-news.firebaseio.com/v0'
const STORIES = 30
const COMMENTS = 2
const AT_ONCE = 8

/** Works through a list a few at a time, and gives the answers in its order. */
async function each<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = []
  let next = 0
  const worker = async () => {
    for (let at = next++; at < items.length; at = next++) [results[at]] = await Promise.allSettled([work(items[at])])
  }
  await Promise.all(Array.from({ length: AT_ONCE }, worker))
  return results
}

/** Hacker News starts a paragraph and never ends it. */
const hackerText = (html: string) => htmlToText(html.replace(/<p>/gi, '\n\n'))

export function storyPost(story: any, comments: any[]): FetchedPost | undefined {
  if (!story?.id || story.type !== 'story' || story.dead || story.deleted || !story.title) return undefined
  const discussion = `https://news.ycombinator.com/item?id=${story.id}`
  const page = safeUrl(story.url)
  const said = typeof story.text === 'string' ? cleanExcerpt(hackerText(story.text)) : ''
  return {
    id: String(story.id),
    site: 'hackernews',
    handle: String(story.by ?? ''),
    by: page && hostLabel(page),
    url: page ?? discussion,
    text: [plain(story.title), said].filter(Boolean).join('\n\n'),
    createdAtMs: count(story.time) * 1000 || Date.now(),
    facts: many(count(story.score), 'point'),
    score: count(story.score),
    discussion: { url: discussion, count: count(story.descendants) },
    comments: comments.flatMap((comment) =>
      comment?.text && comment.by && !comment.dead && !comment.deleted ? [{ by: String(comment.by), text: cleanExcerpt(hackerText(String(comment.text)), 280) }] : [],
    ),
  }
}

async function readHackerNews(list: string): Promise<Found> {
  const ids = await readJson(`${HACKER_NEWS}/${list}stories.json`)
  if (!Array.isArray(ids)) throw new FeedError('failed')
  const item = (id: unknown) => readJson(`${HACKER_NEWS}/item/${Number(id)}.json`)
  const stories = await each(ids.slice(0, STORIES), async (id) => {
    const story = await item(id)
    // They come best first. One that can't be read keeps nothing else away.
    const kids: unknown[] = Array.isArray(story?.kids) ? story.kids.slice(0, COMMENTS) : []
    return storyPost(story, await Promise.all(kids.map((kid) => item(kid).catch(() => undefined))))
  })
  const failed = stories.find((answer) => answer.status === 'rejected')
  if (failed && stories.every((answer) => answer.status === 'rejected')) throw failed.reason
  return {
    info: { name: ownLabel({ site: 'hackernews', handle: list }), url: ownPage({ site: 'hackernews', handle: list }) },
    posts: stories.flatMap((answer) => (answer.status === 'fulfilled' && answer.value ? [answer.value] : [])),
    ranked: true,
    base: 'https://news.ycombinator.com/',
  }
}

// ---------------------------------------------------------------- GitHub

/** A version for trying out, by its tag: v2.0-rc1, 0.181.0-alpha.34, v0.76.0-nightly.20261230. */
const EARLY = /^(?:canary|nightly)|\d[-._]?(?:alpha|beta|canary|dev|insiders?|nightly|pre|preview|rc|snapshot)(?:$|[-._\d])/i

export function parseReleases(xml: string, handle: string): FetchedPost[] {
  const repo = handle.split('/')[1]
  const text = plainArticles(xml)
  const titles = new Map([...text.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map(([, entry]) => [xmlField(entry, 'id')?.trim(), plain(xmlField(entry, 'title'))]))
  const all = parseBlogFeed(text, 'rss', handle).posts.map(({ image: _face, media: _faces, ...post }): FetchedPost => {
    const title = titles.get(post.id) || (post.url.split('/').pop() ?? '')
    const about = (post.text.startsWith(title) ? post.text.slice(title.length) : post.text).trim()
    // Most are named by their number alone, which says nothing among other posts.
    const named = title.toLowerCase().includes(repo.toLowerCase()) ? title : `${repo} ${title}`
    return { ...post, site: 'github', text: [named, about].filter(Boolean).join('\n\n') }
  })
  // Some projects put out several of these a day. Where there is nothing else, the newest stands for them.
  const finished = all.filter(({ url }) => !EARLY.test(url.split('/').pop() ?? ''))
  return finished.length ? finished : all.slice(0, 1)
}

export function parseTrending(html: string): FetchedPost[] {
  const rows = [...html.matchAll(/<article\b[^>]*\bBox-row\b[^>]*>([\s\S]*?)<\/article>/g)].map(([, row]) => row)
  const posts = rows.flatMap((row): FetchedPost[] => {
    const name = row.match(/<h2\b[\s\S]*?<a\b[^>]*\bhref="\/([\w-]+\/[\w.-]+)"/)?.[1]
    if (!name) return []
    const about = plain(row.match(/<p\b[^>]*>([\s\S]*?)<\/p>/)?.[1])
    const language = plain(row.match(/itemprop="programmingLanguage"[^>]*>([^<]*)</)?.[1])
    const stars = plain(row.match(/href="\/[^"]+\/stargazers"[^>]*>([\s\S]*?)<\/a>/)?.[1])
    const lately = row.match(/([\d,.]+)\s+stars?\s+(today|this week|this month)/)
    return [
      {
        id: `trending/${name.toLowerCase()}`,
        site: 'github',
        handle: name.split('/')[0],
        by: language || undefined,
        url: `https://github.com/${name}`,
        text: [name, about].filter(Boolean).join('\n\n'),
        // The page has no dates, so a repository has the time it was first seen there.
        createdAtMs: Date.now(),
        facts: [lately && `${lately[1]} stars ${lately[2]}`, /^\d/.test(stars) && `${stars} in all`].filter(Boolean).join(', ') || undefined,
        score: amount(lately?.[1]),
      },
    ]
  })
  // A chart can be empty, for a rare language; a page that looks different is not that.
  if (!posts.length && !/blankslate/.test(html)) throw new FeedError('failed')
  return posts
}

async function readGitHub(handle: string): Promise<Found> {
  const info = { name: ownLabel({ site: 'github', handle }), url: ownPage({ site: 'github', handle }) }
  const base = 'https://github.com/'
  if (isTrending(handle)) return { info, posts: parseTrending((await read(`https://github.com/${handle}`, 'text/html')).text), ranked: true, base }
  const { text } = await read(`https://github.com/${handle}/releases.atom`, FEED_TYPES)
  if (!looksLikeFeed(text)) throw new FeedError('no-feed')
  return { info, posts: parseReleases(text, handle), base }
}

// ---------------------------------------------------------------- Telegram

const MESSAGE = /<div class="tgme_widget_message ([^"]*)"[^>]*\bdata-post="(\w+)\/(\d+)"/g
const BACKGROUND = String.raw`[^>]*background-image:\s*url\((?:'|&#39;|&quot;)?([^'")&]+)`
const PICTURE = new RegExp(`(?:tgme_widget_message_photo_wrap|tgme_widget_message_video_thumb|link_preview_image|link_preview_right_image)\\b${BACKGROUND}`)
const IS_ADDRESS = /^(?:https?:\/\/|www\.)\S+$|^\S+\.[a-z]{2,}(?:\/\S*)?$/i

/** In a channel a link is often behind a word, so it reads as its words; one that is an address is given whole. */
const telegramText = (html: string) =>
  htmlToText(html.replace(/<a\s([^>]*)>([\s\S]*?)<\/a>/gi, (whole, _attributes: string, inner: string) => (IS_ADDRESS.test(plain(inner)) ? whole : inner)))

export function parseTelegram(html: string, channel: string): FeedResult {
  const starts = [...html.matchAll(MESSAGE)]
  const posts = starts.flatMap((start, index): FetchedPost[] => {
    const [, kind, , id] = start
    // That the channel was made, or got a new picture.
    if (/\bservice_message\b/.test(kind)) return []
    const message = html.slice(start.index, starts[index + 1]?.index)
    const words = message.match(/<div class="tgme_widget_message_text js-message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? ''
    const text = telegramText(words)
    const image = message.match(PICTURE)?.[1]
    if (!text && !image) return []
    const views = plain(message.match(/tgme_widget_message_views"[^>]*>([^<]*)</)?.[1])
    const link = [...words.matchAll(/<a\s[^>]*href="(https?:[^"]+)"/gi)].map(([, href]) => decodeEntities(href)).find((href) => !/^https?:\/\/(?:t|telegram)\.me\//.test(href))
    return [
      {
        id: `${channel.toLowerCase()}/${id}`,
        site: 'telegram',
        handle: channel,
        // The page of the channel at this post: the post's own page mostly asks for the app.
        url: `https://t.me/s/${channel}/${id}`,
        text,
        image,
        link,
        createdAtMs: Date.parse(message.match(/<time\b[^>]*\bdatetime="([^"]+)"/)?.[1] ?? '') || Date.now(),
        facts: views ? `${views} views` : undefined,
        score: amount(views),
      },
    ]
  })
  // The page of a person, a group or a private channel has no posts on it.
  if (!starts.length) throw new FeedError('no-feed')
  return {
    info: { name: metaContent(html, 'og:title'), avatar: metaContent(html, 'og:image'), url: `https://t.me/s/${channel}` },
    // The page has the oldest first.
    posts: posts.reverse(),
  }
}

async function readTelegram(channel: string): Promise<Found> {
  const { text } = await read(`https://t.me/s/${channel}`, 'text/html')
  return { ...parseTelegram(text, channel), base: 'https://t.me/' }
}

export function readOwn({ site, handle }: OwnTarget): Promise<Found> {
  if (site === 'words') return readWords(handle)
  if (site === 'hackernews') return readHackerNews(handle)
  if (site === 'github') return readGitHub(handle)
  return readTelegram(handle)
}
