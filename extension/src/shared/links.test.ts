import { describe, expect, test } from 'bun:test'
import { classifyLink, makeSource, parseLink, safeUrl, sourcePage } from './links'
import { DEFAULT_SITES, MORE_SITES, STARTER_PACKS, STARTER_WORKSPACES } from './sites'

const feed = (input: string) => {
  const link = classifyLink(input)
  return link?.kind === 'feed' ? { site: link.target.site, handle: link.target.handle, origins: link.origins } : link?.kind
}

describe('what a pasted link is', () => {
  test('open sites are followed, and Chrome is asked for one address only', () => {
    expect(feed('https://bsky.app/profile/bsky.app')).toEqual({ site: 'bluesky', handle: 'bsky.app', origins: ['https://public.api.bsky.app/*'] })
    expect(feed('https://mastodon.social/@Gargron')).toEqual({ site: 'mastodon', handle: 'Gargron@mastodon.social', origins: ['https://mastodon.social/*'] })
    expect(feed('@Gargron@mastodon.social')).toEqual({ site: 'mastodon', handle: 'Gargron@mastodon.social', origins: ['https://mastodon.social/*'] })
    expect(feed('medium.com/@ev')).toEqual({ site: 'medium', handle: '@ev', origins: ['https://medium.com/*'] })
    expect(feed('https://importai.substack.com/p/some-post')).toEqual({ site: 'substack', handle: 'importai', origins: ['https://importai.substack.com/*'] })
    expect(feed('https://matt.wordpress.com')).toEqual({ site: 'wordpress', handle: 'matt', origins: ['https://matt.wordpress.com/*'] })
    expect(feed('http://example.com/feed.xml')).toEqual({ site: 'rss', handle: 'https://example.com/feed.xml', origins: ['https://example.com/*'] })
  })

  test('the big social sites open as tabs, with a name that says whose page it is', () => {
    const tab = (input: string) => {
      const link = classifyLink(input)
      return link?.kind === 'tab' ? link.title : link?.kind
    }
    expect(tab('https://x.com/nasa')).toBe('@nasa · X')
    expect(tab('https://twitter.com/nasa')).toBe('@nasa · X')
    expect(tab('https://www.instagram.com/nasa/')).toBe('@nasa · Instagram')
    expect(tab('https://www.linkedin.com/in/some-one/')).toBe('some-one · LinkedIn')
    expect(tab('https://www.linkedin.com/company/os3infotech/')).toBe('os3infotech · LinkedIn')
    expect(tab('https://www.youtube.com/@NASA/videos')).toBe('@NASA · YouTube')
    expect(tab('https://www.reddit.com/r/LocalLLaMA/')).toBe('r/LocalLLaMA · Reddit')
    // Their feeds too: these sites are not read, whatever address is pasted.
    expect(tab('https://www.reddit.com/r/LocalLLaMA/.rss')).toBe('r/LocalLLaMA · Reddit')
    expect(tab('https://www.youtube.com/feeds/videos.xml?channel_id=UC1')).toBe('YouTube')
    expect(tab('https://www.tiktok.com/@nasa')).toBe('@nasa · TikTok')
  })

  test('hosts that only look like a known one are not taken for it', () => {
    expect(classifyLink('https://fedex.com/')?.kind).toBe('lookup')
    expect(classifyLink('https://notlinkedin.com/')?.kind).toBe('lookup')
    expect(classifyLink('https://x.com.example.org/nasa')?.kind).toBe('lookup')
  })

  test('any other site is looked at for a feed', () => {
    expect(classifyLink('simonwillison.net')).toEqual({ kind: 'lookup', host: 'simonwillison.net', url: 'https://simonwillison.net/', origins: ['https://simonwillison.net/*'] })
  })

  test('words are not links', () => {
    for (const words of ['', 'open ai', 'openai', 'v1.5', 'javascript:alert(1)', 'file:///etc/passwd', 'chrome://settings', 'https://user:pw@example.com']) {
      expect(parseLink(words)).toBeUndefined()
    }
  })
})

test('only web addresses are safe to open', () => {
  expect(safeUrl('javascript:alert(1)')).toBeUndefined()
  expect(safeUrl('data:text/html,x')).toBeUndefined()
  expect(safeUrl('/post/1', 'https://example.com/feed')).toBe('https://example.com/post/1')
})

test('a feed opens as its site, not as markup', () => {
  expect(sourcePage(makeSource({ site: 'rss', handle: 'https://openai.com/news/rss.xml' }))).toBe('https://openai.com/')
})

test('what Synora starts with is all usable', () => {
  for (const pack of STARTER_PACKS) for (const { url } of pack.links) expect([url, classifyLink(url)?.kind]).toEqual([url, 'feed'])
  const sites = [...DEFAULT_SITES, ...MORE_SITES]
  for (const { url } of sites) expect(safeUrl(url)).toBe(url)
  expect(new Set(sites.map(({ id }) => id)).size).toBe(sites.length)
  expect(STARTER_WORKSPACES.every(({ sites: panes }) => panes.length === 4)).toBe(true)
})
