/**
 * The daily digest: the ten posts since yesterday most worth a look, picked on this computer.
 *
 * Feeds don't say how popular a post is, so the pick goes by what Synora does know: how many of the
 * sources someone follows have the same story, and how often each source posts.
 */
import { removeTrackingParams } from '@/lib/url'
import { hostLabel, safeUrl } from './links'
import type { StoredPost } from './types'

export const DIGEST_SIZE = 10
/** Fewer than this are quicker read in the feed itself. */
const FEWEST = 3
/** Comparing every pair of posts takes longer than it is worth past this many. */
const MOST_COMPARED = 400

export interface DigestItem {
  post: StoredPost
  /** Posts on the same story, one from each other source that has it. */
  others: StoredPost[]
}

const ARTICLE_SITES = new Set<string>(['rss', 'medium', 'substack', 'wordpress', 'news', 'hackernews', 'github'])
/** Whether its text is a headline and how it starts, and not all there is of it. */
export const isArticle = (post: StoredPost) => ARTICLE_SITES.has(post.site)

/** The start of yesterday, by the clock of this computer. */
export function digestStart(now: number): number {
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  day.setDate(day.getDate() - 1)
  return day.getTime()
}

/** The day a digest is of, as it is kept when someone folds it away. */
export const dayKey = (now: number) => {
  const day = new Date(now)
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

/** One address for a page however it was linked; a site's front page is no story, so it has none. */
function storyLink(value: string | undefined): string | undefined {
  const url = safeUrl(value)
  if (!url) return undefined
  const clean = new URL(removeTrackingParams(url))
  const path = clean.pathname.replace(/\/+$/, '')
  return path || clean.search ? `${hostLabel(clean.toString())}${path}${clean.search}` : undefined
}

const LINKS = /https?:\/\/[^\s<>"')\]]+/g

/** What a post is about, as links: an article's own page, or the pages a social post shares. */
const storyLinks = (post: StoredPost) =>
  new Set([post.url, post.link, ...(isArticle(post) ? [] : (post.text.match(LINKS) ?? []).map((link) => link.replace(/[.,;:!?…]+$/, '')))].flatMap((link) => storyLink(link) ?? []))

// Words that many headlines share without being about the same thing.
const COMMON = new Set(
  (
    'about after all and are but can for from get has have here how its new not now one our out over says than that the their these they this ' +
    'top was what when where which who why will with you your daily weekly week today day news update updates edition issue live latest ' +
    'january february march april may june july august september october november december ' +
    'monday tuesday wednesday thursday friday saturday sunday'
  ).split(' '),
)

const headline = (post: StoredPost) => post.text.split('\n')[0]

const titleWords = (post: StoredPost) =>
  new Set(isArticle(post) ? (headline(post).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => word.length > 2 && !/^\d+$/.test(word) && !COMMON.has(word)) : [])

function sameTitle(a: Set<string>, b: Set<string>): boolean {
  let shared = 0
  for (const word of a) if (b.has(word)) shared++
  return shared >= 3 && shared / Math.max(a.size, b.size) >= 0.5
}

interface Story {
  posts: StoredPost[]
  links: Set<string>
  /** The words of each headline of it. */
  titles: Set<string>[]
}

const newestFirst = (a: StoredPost, b: StoredPost) => b.createdAtMs - a.createdAtMs

/**
 * The top posts since yesterday, best first:
 *
 * 1. Stories that more of the sources have come first.
 * 2. Then each source has its newest post, before any has a second one, so that one busy source does
 *    not fill the list.
 * 3. Within a round, sources that post seldom go before those that post all day.
 *
 * Reposts and posts with no words are left to the feed. Whether a post was read changes nothing, so
 * the list stays the same while it is being read.
 */
export function pickDigest(posts: StoredPost[], now: number): DigestItem[] {
  const since = digestStart(now)
  const recent = posts
    .filter((post) => post.createdAtMs >= since && post.createdAtMs <= now + 60 * 60 * 1000)
    // The time of a post without a date is when Synora first saw it. It is only news if it came later.
    .filter((post) => post.text && !post.repostOf && (!post.undated || post.firstSeenAt > 0))
    .sort(newestFirst)
    .slice(0, MOST_COMPARED)

  let stories: Story[] = []
  for (const post of recent) {
    const links = storyLinks(post)
    const title = titleWords(post)
    const same = stories.filter(
      (item) =>
        [...links].some((link) => item.links.has(link)) ||
        // A series repeats its own headline, so a like one counts only from another source.
        (item.posts.every(({ source }) => source !== post.source) && item.titles.some((other) => sameTitle(title, other))),
    )
    // A post can be what ties two stories together: one has its link, the other its headline.
    const story: Story = {
      posts: [...same.flatMap((item) => item.posts), post].sort(newestFirst),
      links: new Set([...same.flatMap((item) => [...item.links]), ...links]),
      titles: [...same.flatMap((item) => item.titles), title],
    }
    stories = [...stories.filter((item) => !same.includes(item)), story]
  }

  const perSource = new Map<string, number>()
  for (const { source } of recent) perSource.set(source, (perSource.get(source) ?? 0) + 1)

  // Each story as its article where it has one, and its newest post otherwise.
  const items = stories.map(({ posts: all }) => {
    const post = all.find(isArticle) ?? all[0]
    const others = all.filter((item, index) => item.source !== post.source && all.findIndex(({ source }) => source === item.source) === index)
    return { post, others }
  })

  const turns = new Map<string, number>()
  return items
    .sort((a, b) => newestFirst(a.post, b.post))
    .map((item) => {
      // A story that several sources have does not use up a turn of the one it is shown from.
      const turn = item.others.length ? 0 : (turns.get(item.post.source) ?? 0)
      if (!item.others.length) turns.set(item.post.source, turn + 1)
      return { ...item, turn }
    })
    .sort(
      (a, b) =>
        b.others.length - a.others.length ||
        a.turn - b.turn ||
        perSource.get(a.post.source)! - perSource.get(b.post.source)! ||
        newestFirst(a.post, b.post),
    )
    .slice(0, DIGEST_SIZE)
    .map(({ post, others }) => ({ post, others }))
}

/** Whether there is enough for a digest. */
export const worthShowing = (items: DigestItem[]) => items.length >= FEWEST
