import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { FeedError, fetchSource, findFeed } from './fetch'

const real = { fetch: globalThis.fetch, chrome: (globalThis as any).chrome }
let answers: Record<string, string | number | Error>
let allowed: boolean
let asked: { url: string; init?: RequestInit }[]

beforeEach(() => {
  answers = {}
  asked = []
  allowed = true
  ;(globalThis as any).chrome = { permissions: { contains: async () => allowed } }
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push({ url, init })
    const answer = answers[url] ?? 404
    if (answer instanceof Error) throw answer
    return typeof answer === 'number' ? new Response('', { status: answer }) : new Response(answer)
  }) as unknown as typeof fetch
})

afterEach(() => {
  globalThis.fetch = real.fetch
  ;(globalThis as any).chrome = real.chrome
})

const code = async (work: Promise<unknown>) => {
  try {
    await work
  } catch (error) {
    if (error instanceof FeedError) return error.code
    throw error
  }
}

const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>An &amp;amp; blog</title>
<item><title>First &#8217;post&#8217;</title><link>/one</link><guid>1</guid><pubDate>Thu, 24 Dec 2026 10:00:00 GMT</pubDate>
<description><![CDATA[<style>.a{color:red}</style><p>Read <a href="https://example.com/long/address">this page</a>&nbsp;now&hellip;</p><img src="/pic.jpg">]]></description></item>
<item><title>Undated A</title><link>https://example.com/a</link></item>
<item><title>Undated B</title><link>https://example.com/b</link></item>
<item><title>Bad</title><link>javascript:alert(1)</link></item></channel></rss>`

describe('reading a feed', () => {
  test('gives clean text and whole addresses, and leaves out links that are not web pages', async () => {
    answers['https://example.com/feed'] = RSS
    const { info, posts } = await fetchSource({ site: 'rss', handle: 'https://example.com/feed' })
    expect(info.name).toBe('An & blog')
    expect(posts.map(({ url }) => url)).toEqual(['https://example.com/one', 'https://example.com/a', 'https://example.com/b'])
    expect(posts[0].text).toBe('First ’post’\n\nRead this page now…')
    expect(posts[0].image).toBe('https://example.com/pic.jpg')
    // Without dates, posts stay in the feed's order.
    expect(posts[1].createdAtMs).toBeGreaterThan(posts[2].createdAtMs)
  })

  test('sends no cookies and no made-up browser', async () => {
    answers['https://example.com/feed'] = RSS
    await fetchSource({ site: 'rss', handle: 'https://example.com/feed' })
    expect(asked[0].init?.credentials).toBe('omit')
    expect(Object.keys(asked[0].init?.headers ?? {})).toEqual(['accept'])
  })

  test('tells what went wrong', async () => {
    const source = { site: 'rss', handle: 'https://example.com/feed' } as const
    expect(await code(fetchSource(source))).toBe('not-found')
    answers['https://example.com/feed'] = 429
    expect(await code(fetchSource(source))).toBe('rate-limited')
    answers['https://example.com/feed'] = '<!doctype html><html></html>'
    expect(await code(fetchSource(source))).toBe('no-feed')
    answers['https://example.com/feed'] = new TypeError('Failed to fetch')
    expect(await code(fetchSource(source))).toBe('unreachable')
    allowed = false
    expect(await code(fetchSource(source))).toBe('permission')
  })
})

test('a page is looked at for the feed it names', async () => {
  answers['https://blog.example/'] = '<html><head><link rel="alternate" type="application/rss+xml" href="/rss.xml"></head></html>'
  expect(await findFeed('https://blog.example/')).toEqual({ target: { site: 'rss', handle: 'https://blog.example/rss.xml' }, page: 'https://blog.example/' })
  answers['https://plain.example/'] = '<html></html>'
  expect(await code(findFeed('https://plain.example/'))).toBe('no-feed')
})

test('a Mastodon account is found on the server its domain names', async () => {
  const lookup = 'api/v1/accounts/lookup?acct=ana%40example.org'
  answers['https://example.org/.well-known/webfinger?resource=acct%3Aana%40example.org'] = JSON.stringify({ links: [{ rel: 'self', href: 'https://social.example.org/users/ana' }] })
  answers[`https://social.example.org/${lookup}`] = JSON.stringify({ id: '7', display_name: 'Ana', url: 'https://social.example.org/@ana' })
  answers['https://social.example.org/api/v1/accounts/7/statuses?limit=30&exclude_replies=true'] = JSON.stringify([
    { id: '1', uri: 'https://social.example.org/users/ana/statuses/1', content: '<p>Hello</p>', created_at: '2026-12-24T10:00:00Z', favourites_count: 3, account: { acct: 'ana' } },
    { id: '2', uri: 'https://social.example.org/users/ana/statuses/2', created_at: '2026-12-24T09:00:00Z', favourites_count: 0, account: { acct: 'ana' }, reblog: { id: '9', uri: 'https://other.example/9', content: '<p>Shared</p>', favourites_count: 412, account: { acct: 'ben@other.example' } } },
  ])
  const { info, posts } = await fetchSource({ site: 'mastodon', handle: 'ana@example.org' })
  expect(info).toMatchObject({ name: 'Ana', url: 'https://social.example.org/@ana' })
  expect(posts[0]).toMatchObject({ text: 'Hello', url: 'https://social.example.org/@ana/1', score: 3 })
  // What it shares has the likes of the post itself.
  expect(posts[1]).toMatchObject({ text: 'Shared', score: 412 })
})

test('the posts of a Bluesky account come with their likes, which are not written under them', async () => {
  const item = (rkey: string, likeCount?: number) => ({ post: { uri: `at://did:plc:abc/app.bsky.feed.post/${rkey}`, author: { handle: 'ana.example' }, record: { text: rkey, createdAt: '2026-12-24T10:00:00Z' }, likeCount } })
  answers['https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=ana.example&limit=30&filter=posts_no_replies'] = JSON.stringify({ feed: [item('a', 57), item('b', 0), item('c')] })
  const { posts } = await fetchSource({ site: 'bluesky', handle: 'ana.example' })
  expect(posts.map(({ score, facts }) => [score, facts])).toEqual([[57, undefined], [0, undefined], [undefined, undefined]])
})
