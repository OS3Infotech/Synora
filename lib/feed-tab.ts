/** The feed of watched profiles is shown in a tab of its own, at this address. */
export const FEED_TAB_URL = 'nora://feed'

/** Social feed — same tab as feed but pre-filtered to social sources only. */
export const SOCIAL_FEED_TIMELINE_ID = '__social__'
export const SOCIAL_FEED_TAB_URL = `${FEED_TAB_URL}?timeline=${encodeURIComponent(SOCIAL_FEED_TIMELINE_ID)}`

/** Social sites that appear in the Social Feed. */
export const SOCIAL_FEED_SITES = new Set(['instagram', 'facebook', 'x', 'threads', 'tiktok', 'bluesky', 'mastodon'])

/**
 * The profiles a feed tab shows: all of a timeline's own, whatever their site; the social ones for the
 * Social Feed; and the rest for the whole feed. What is counted as unread goes by it too.
 */
export const feedProfiles = <T extends { site: string; timelineId?: string }>(
  profiles: T[],
  feedId: string | undefined,
  timelineId: string | undefined,
) => {
  if (feedId === SOCIAL_FEED_TIMELINE_ID) return profiles.filter((profile) => SOCIAL_FEED_SITES.has(profile.site))
  if (timelineId) return profiles.filter((profile) => profile.timelineId === timelineId)
  return profiles.filter((profile) => !SOCIAL_FEED_SITES.has(profile.site))
}

export const isFeedTabUrl = (url: string | null | undefined) =>
  !!url && (url === FEED_TAB_URL || url.startsWith(`${FEED_TAB_URL}?`))

export const isSocialFeedTabUrl = (url: string | null | undefined) =>
  !!url && url === SOCIAL_FEED_TAB_URL

/** The address of a feed tab showing a timeline; the whole feed when there is none. */
export const feedTabUrl = (timelineId?: string) =>
  timelineId ? `${FEED_TAB_URL}?timeline=${encodeURIComponent(timelineId)}` : FEED_TAB_URL

/** The timeline a feed tab shows; undefined for the whole feed. */
export const getFeedTimelineId = (url: string | null | undefined): string | undefined => {
  if (!isFeedTabUrl(url)) return undefined
  const query = url!.slice(FEED_TAB_URL.length + 1)
  return new URLSearchParams(query).get('timeline') || undefined
}

/** What the header's reload and scroll to top do in a feed tab, which has no webview to do them. */
export interface FeedTabActions {
  refresh: () => void
  scrollToTop: () => void
}

export const feedTabActions = new Map<string, FeedTabActions>()
