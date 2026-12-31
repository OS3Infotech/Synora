/**
 * How popular a post is, where its site tells: its points, likes, stars or views. Someone can have a source
 * show only the posts that reached a number. The others are kept, unseen, so that one shows once it gets
 * there, and all of them do when the number is taken away.
 */
import { isTrending } from './own-sites'
import type { FeedSite, Source, StoredPost } from './types'

const TIMES: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9 }

/** The number a text starts with, as sites shorten them: 312 points, 1,579 stars today, 2.1K views. */
export function amount(text: string | undefined): number | undefined {
  const [, digits, unit = ''] = text?.match(/^\s*(\d[\d,]*(?:\.\d+)?)\s*([KMB]\b)?/i) ?? []
  return digits ? Math.round(Number(digits.replace(/,/g, '')) * (TIMES[unit.toUpperCase()] ?? 1)) : undefined
}

/** What a source counts, or undefined when it does not tell how popular its posts are. */
export function counts({ site, handle }: { site: FeedSite; handle: string }): string | undefined {
  if (site === 'hackernews') return 'points'
  if (site === 'telegram') return 'views'
  // Of what words find, only the posts on Bluesky have any.
  if (site === 'words' || site === 'bluesky' || site === 'mastodon') return 'likes'
  if (site === 'github' && isTrending(handle)) return `stars ${/since=weekly/.test(handle) ? 'this week' : /since=monthly/.test(handle) ? 'this month' : 'today'}`
  return undefined
}

/** A post kept by a version that had no score yet has it in what its site told of it. */
export const scoreOf = (post: Pick<StoredPost, 'score' | 'facts'>) => post.score ?? (/^\S+ in all/.test(post.facts ?? '') ? undefined : amount(post.facts))

/** A post whose site does not tell, such as news, is never held back for it. */
export function reaches(post: Pick<StoredPost, 'score' | 'facts'>, minScore: number | undefined): boolean {
  const score = minScore ? scoreOf(post) : undefined
  return score === undefined || score >= minScore!
}

const MOST = 1_000_000_000

/** A number as it was typed or read from a file; undefined when it holds nothing back. */
export function tidyMinScore(value: unknown): number | undefined {
  const number = Math.floor(Number(typeof value === 'string' ? value.replace(/[\s,]/g, '') : typeof value === 'number' ? value : NaN))
  return number > 0 ? Math.min(number, MOST) : undefined
}

export const filterable = (sources: Source[]) => sources.filter((source) => counts(source))
