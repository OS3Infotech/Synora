import type { WatchPost, WatchProfileInfo, WatchSite } from '@/lib/watch/types'

/** The sites whose posts Synora shows in the feed, each through a feed or an open API made for it. */
export const FEED_SITES = ['rss', 'medium', 'substack', 'wordpress', 'bluesky', 'mastodon'] as const
export type SharedSite = (typeof FEED_SITES)[number]

/** Sources that only the extension has, read by src/feed/own.ts. 'words' is a word or phrase, looked for in the news and on Bluesky. */
export const OWN_SITES = ['words', 'hackernews', 'github', 'telegram'] as const
export type OwnSite = (typeof OWN_SITES)[number]

export type FeedSite = SharedSite | OwnSite
/** Where a post itself is from: what followed words find is news, or a post on Bluesky. */
export type PostSite = WatchSite | Exclude<OwnSite, 'words'> | 'news'

export const isFeedSite = (site: string): site is SharedSite => (FEED_SITES as readonly string[]).includes(site)
export const isOwnSite = (site: string): site is OwnSite => (OWN_SITES as readonly string[]).includes(site)

/** A source someone follows. Written by the pages only; what the last check told is in SourceStatus. */
export interface Source {
  key: string
  site: FeedSite
  handle: string
  name?: string
  /** The page to open for it, when it is not the one its handle gives. */
  url?: string
  topic?: string
  addedAt: number
  checkIntervalMinutes?: number
  /** Only posts with this many points, likes, stars or views show. See popularity.ts. */
  minScore?: number
}

export type SourceError = 'permission' | 'unreachable' | 'rate-limited' | 'not-found' | 'no-feed' | 'failed'

/** How the last check of a source went. Written by the worker only, so the two never overwrite each other. */
export interface SourceStatus {
  name?: string
  avatar?: string
  url?: string
  lastCheckedAt?: number
  lastSuccessAt?: number
  retryAfter?: number
  error?: SourceError
  /** Of a source that is read in several places, the ones that did not answer. */
  missed?: string[]
}

export interface StoredPost extends Omit<WatchPost, 'site'> {
  site: PostSite
  /** The key of the source it came from. */
  source: string
  /** Who published or wrote it, where its source brings many together. */
  by?: string
  /** What its site tells of it: its points, its stars, how often it was seen. */
  facts?: string
  /** The most points, likes, stars or views it was seen with. */
  score?: number
  /** Where it is talked about, when that is another page than its own. */
  discussion?: { url: string; count: number }
  /** What is said there, best first. */
  comments?: { by: string; text: string }[]
  read?: boolean
  /** Its site gave no date, so its time is when Synora first saw it. */
  undated?: boolean
}

export type FetchedPost = Omit<StoredPost, 'key' | 'source' | 'firstSeenAt' | 'read'> & { repostedAtUnknown?: boolean }

/** What a check of a source found. */
export interface FeedResult {
  info: WatchProfileInfo
  posts: FetchedPost[]
  /** In order of rank and not of time: a post that was not there before is news, however old it is. */
  ranked?: boolean
  missed?: string[]
}

/** A site or profile that opens in one click. */
export interface SiteLink {
  id: string
  title: string
  url: string
}

export type AccountSite = 'x' | 'instagram' | 'linkedin' | 'reddit' | 'web'

/** An account on a big social site, shown on the overview. */
export interface Account {
  site: AccountSite
  /** With the kind of page where a site has several: company/openai or in/name on LinkedIn, r/name or u/name on Reddit. */
  handle: string
  name?: string
  /** Whose it is, when somebody has accounts on several sites. They share a card. */
  group?: string
  /** The list of names it was added with. */
  list?: string
}

/** split: Split View pairs. tiles: one small window each. tabs: one tab group. */
export type WorkspaceLayout = 'split' | 'tiles' | 'tabs'

export interface Workspace {
  id: string
  name: string
  layout: WorkspaceLayout
  sites: { title: string; url: string }[]
}

export type SocialSite = 'x' | 'linkedin' | 'instagram' | 'reddit'
export type Look = 'system' | 'light' | 'dark'
export type Accent = 'mint' | 'ocean' | 'violet' | 'sunset'

export type OpenPosts = 'beside' | 'reading-tab' | 'new-tab'

export interface Settings {
  background: boolean
  checkIntervalMinutes: number
  openPosts: OpenPosts
  notify: boolean
  siteIcons: boolean
  digest: boolean
  /** The day whose digest was folded away; the next day's shows again. */
  digestFolded: string
  /** How many stories a topic gets in the digest, where that was chosen; '' stands for sources without a topic. */
  digestLimits: Record<string, number>
  /** Whether Synora has already asked once to name and fold tab groups. */
  askedTabGroups: boolean
  /** The sites whose sign-in page Synora has opened. It can't tell whether someone is signed in. */
  signedIn: SocialSite[]
  look: Look
  accent: Accent
}

export const DEFAULT_SETTINGS: Settings = {
  background: true,
  checkIntervalMinutes: 60,
  openPosts: 'beside',
  notify: false,
  siteIcons: false,
  digest: true,
  digestFolded: '',
  digestLimits: {},
  askedTabGroups: false,
  signedIn: [],
  look: 'system',
  accent: 'mint',
}

/** Everything kept in chrome.storage.local. Posts are in IndexedDB. */
export interface State {
  sources: Source[]
  accounts: Account[]
  status: Record<string, SourceStatus>
  sites: SiteLink[]
  workspaces: Workspace[]
  settings: Settings
}

export interface Area {
  left: number
  top: number
  width: number
  height: number
}

export const genId = () => crypto.randomUUID()
