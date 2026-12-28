import { describe, expect, it } from 'bun:test'
import { FEED_TAB_URL, SOCIAL_FEED_TIMELINE_ID, feedProfiles, feedTabUrl, getFeedTimelineId, isFeedTabUrl } from './feed-tab'

describe('isFeedTabUrl', () => {
  it('tells the feed tab from web pages', () => {
    expect(isFeedTabUrl(FEED_TAB_URL)).toBe(true)
    expect(isFeedTabUrl(`${FEED_TAB_URL}?id=abc`)).toBe(true)
    expect(isFeedTabUrl('nora://feeds')).toBe(false)
    expect(isFeedTabUrl('https://feed')).toBe(false)
    expect(isFeedTabUrl('')).toBe(false)
    expect(isFeedTabUrl(undefined)).toBe(false)
  })
})

describe('feedTabUrl', () => {
  it('names the timeline a tab shows, and none for the whole feed', () => {
    expect(feedTabUrl()).toBe(FEED_TAB_URL)
    expect(getFeedTimelineId(feedTabUrl())).toBeUndefined()
    expect(getFeedTimelineId(feedTabUrl('a b'))).toBe('a b')
    expect(getFeedTimelineId('https://x.com/?timeline=a')).toBeUndefined()
  })
})

describe('feedProfiles', () => {
  const profiles = [
    { key: 'x', site: 'x', timelineId: 'mine' },
    { key: 'instagram', site: 'instagram' },
    { key: 'reddit', site: 'reddit', timelineId: 'mine' },
    { key: 'rss', site: 'rss' },
  ]
  const shown = (feedId?: string, timelineId?: string) => feedProfiles(profiles, feedId, timelineId).map(({ key }) => key)

  it('shows every profile put in a timeline, social ones included', () => {
    expect(shown('mine', 'mine')).toEqual(['x', 'reddit'])
  })

  it('splits the rest between the Social Feed and the whole feed', () => {
    expect(shown(SOCIAL_FEED_TIMELINE_ID)).toEqual(['x', 'instagram'])
    expect(shown()).toEqual(['reddit', 'rss'])
  })

  it('shows the whole feed for a timeline that is gone', () => {
    expect(shown('deleted')).toEqual(['reddit', 'rss'])
  })
})
