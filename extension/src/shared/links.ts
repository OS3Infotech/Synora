/** What a pasted link is to Synora: something to follow in the feed, or a site to open in one click. */
import { blogRssUrl } from '@/lib/watch/sites/blog'
import { getWatchTarget, splitMastodonHandle, watchKey, watchProfileUrl, watchSourceLabel } from '@/lib/watch/target'
import { watchSiteLabels } from '@/lib/watch/types'
import { accountName, accountOf } from './accounts'
import { isTelegramHost, OWN_SITE_LABELS, ownLabel, ownOrigins, ownPage, ownTarget, tidyWords } from './own-sites'
import { isFeedSite, isOwnSite, type Account, type FeedSite, type Source } from './types'

export interface FeedTarget {
  site: FeedSite
  handle: string
}

export type LinkKind =
  | { kind: 'feed'; target: FeedTarget; label: string; siteName: string; url: string; /** As it was pasted. */ pasted: string; origins: string[] }
  | { kind: 'tab'; siteName: string; title: string; url: string; /** When it can be on the overview. */ account?: Pick<Account, 'site' | 'handle'> }
  | { kind: 'lookup'; host: string; url: string; origins: string[] }

export const siteLabels = { ...watchSiteLabels, ...OWN_SITE_LABELS }

export const targetKey = ({ site, handle }: FeedTarget) => (isOwnSite(site) ? `${site}:${handle.toLowerCase()}` : watchKey({ site, handle }))
export const targetLabel = ({ site, handle }: FeedTarget) => (isOwnSite(site) ? ownLabel({ site, handle }) : watchSourceLabel({ site, handle }))
export const targetPage = ({ site, handle }: FeedTarget) => (isOwnSite(site) ? ownPage({ site, handle }) : watchProfileUrl({ site, handle }))

const BLUESKY_API = 'https://public.api.bsky.app/*'

/** Sites whose posts Synora does not read. They open as tabs, signed in as the user already is. */
const TAB_ONLY: [RegExp, string][] = [
  [/^(?:x|twitter)\.com$/, 'X'],
  [/(?:^|\.)instagram\.com$/, 'Instagram'],
  [/^threads\.(?:com|net)$/, 'Threads'],
  [/(?:^|\.)facebook\.com$/, 'Facebook'],
  [/^(?:m\.)?tiktok\.com$/, 'TikTok'],
  [/(?:^|\.)linkedin\.com$/, 'LinkedIn'],
  [/^(?:(?:m|music)\.)?youtube\.com$|^youtu\.be$/, 'YouTube'],
  [/(?:^|\.)reddit\.com$/, 'Reddit'],
  [/(?:^|\.)pinterest\.[a-z.]+$/, 'Pinterest'],
  [/(?:^|\.)twitch\.tv$/, 'Twitch'],
  [/(?:^|\.)quora\.com$/, 'Quora'],
  [/^(?:m\.)?vk\.com$/, 'VK'],
  [/^chatgpt\.com$/, 'ChatGPT'],
  [/^claude\.ai$/, 'Claude'],
  [/^gemini\.google\.com$/, 'Gemini'],
  [/^perplexity\.ai$/, 'Perplexity'],
  [/^grok\.com$/, 'Grok'],
  [/^copilot\.microsoft\.com$/, 'Copilot'],
  [/^poe\.com$/, 'Poe'],
  [/^character\.ai$/, 'Character.AI'],
  [/^web\.whatsapp\.com$/, 'WhatsApp'],
  [/^web\.telegram\.org$/, 'Telegram'],
  [/(?:^|\.)discord\.com$/, 'Discord'],
  [/(?:^|\.)slack\.com$/, 'Slack'],
]

const bareHost = (hostname: string) => hostname.toLowerCase().replace(/^www\./, '')

/** An address that is safe to open or load: http or https only, whatever a feed or a file says. */
export function safeUrl(value: string | undefined | null, base?: string): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value, base)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : undefined
  } catch {
    return undefined
  }
}

/** The link in what was typed, made whole; undefined when it is words to search for. */
export function parseLink(input: string): string | undefined {
  const text = input.trim()
  if (!text || /\s/.test(text)) return undefined
  // A Mastodon handle as people write it: @user@server.
  const handle = text.match(/^@([A-Za-z0-9_]{1,30})@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i)
  if (handle) return `https://${handle[2].toLowerCase()}/@${handle[1]}`
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) && !/^https?:\/\//i.test(text)) return undefined
  const url = safeUrl(/^https?:\/\//i.test(text) ? text.replace(/^http:/i, 'https:') : `https://${text}`)
  if (!url) return undefined
  const { hostname, username, password } = new URL(url)
  if (username || password) return undefined
  return /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(hostname) ? url : undefined
}

export const originOf = (url: string) => `${new URL(url).origin}/*`

/** The addresses Chrome has to let Synora read for a source, as few as there can be. */
export function sourceOrigins({ site, handle }: FeedTarget): string[] {
  if (isOwnSite(site)) return ownOrigins({ site, handle })
  if (site === 'bluesky') return [BLUESKY_API]
  if (site === 'mastodon') return [`https://${splitMastodonHandle(handle).host}/*`]
  return [originOf(blogRssUrl(site, handle).replace(/^http:/i, 'https:'))]
}

/**
 * The same addresses with and without www. A site can send one on to the other, and Chrome lets Synora
 * follow it there only when both are allowed; so both are asked for in one question.
 */
export const withTwins = (origins: string[]): string[] => [
  ...new Set(
    origins.flatMap((origin) => {
      const host = new URL(origin.replace(/\*$/, '')).hostname
      if (host.startsWith('www.')) return [origin, origin.replace('://www.', '://')]
      return host.split('.').length === 2 ? [origin, origin.replace('://', '://www.')] : [origin]
    }),
  ),
]

const tabTitle = (url: URL, siteName: string) => {
  const target = getWatchTarget(url.toString())
  if (target && !isFeedSite(target.site)) return `${watchSourceLabel(target)} · ${siteName}`
  // linkedin.com/in/name, linkedin.com/company/name, youtube.com/@name, pinterest.com/name and the like.
  const parts = url.pathname.split('/').filter(Boolean)
  const name = parts.find((part) => part.startsWith('@')) || (/^(?:in|company|school|c|channel|user)$/.test(parts[0]) ? parts[1] : undefined)
  if (!name) return siteName
  try {
    return `${decodeURIComponent(name)} · ${siteName}`
  } catch {
    return `${name} · ${siteName}`
  }
}

const followable = (target: FeedTarget, pasted: string): Extract<LinkKind, { kind: 'feed' }> => ({
  kind: 'feed',
  target,
  label: targetLabel(target),
  siteName: siteLabels[target.site],
  url: targetPage(target),
  pasted,
  origins: withTwins(sourceOrigins(target)),
})

/** Words to follow, as something to follow like any link. */
export function followWords(input: string): Extract<LinkKind, { kind: 'feed' }> | undefined {
  const handle = tidyWords(input)
  if (!handle) return undefined
  const target: FeedTarget = { site: 'words', handle }
  return followable(target, targetPage(target))
}

export function classifyLink(input: string): LinkKind | undefined {
  const url = parseLink(input)
  if (!url) return undefined
  const parsed = new URL(url)
  const host = bareHost(parsed.hostname)
  const tabOnly = TAB_ONLY.find(([pattern]) => pattern.test(host))
  const account = tabOnly && accountOf(url)
  if (tabOnly) return { kind: 'tab', siteName: tabOnly[1], title: tabTitle(parsed, tabOnly[1]), url, ...(account ? { account } : {}) }
  const own = ownTarget(url)
  if (own) return followable(own, url)
  // A private channel, a bot or an invitation.
  if (isTelegramHost(host)) return { kind: 'tab', siteName: 'Telegram', title: 'Telegram', url }
  const target = getWatchTarget(url)
  if (target && isFeedSite(target.site)) return followable({ site: target.site, handle: target.handle }, url)
  const page = accountOf(url)
  if (page) return { kind: 'tab', siteName: 'its website', title: accountName(page), url, account: page }
  return { kind: 'lookup', host, url, origins: withTwins([originOf(url)]) }
}

export const makeSource = (target: FeedTarget, extra: Partial<Source> = {}): Source => ({
  ...target,
  ...extra,
  key: targetKey(target),
  addedAt: extra.addedAt ?? Date.now(),
})

export const sourceName = (source: Source, status?: { name?: string }) => source.name || status?.name || targetLabel(source)

export const sourcePage = (source: Source, status?: { url?: string }) => {
  if (source.url) return source.url
  if (status?.url) return status.url
  // A feed's own address shows markup, so its site is opened instead.
  return source.site === 'rss' ? `${new URL(blogRssUrl('rss', source.handle)).origin}/` : targetPage(source)
}

export const hostLabel = (url: string) => {
  try {
    return bareHost(new URL(url).hostname)
  } catch {
    return url
  }
}
