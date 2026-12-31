import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { FeedError, fetchSource } from './fetch'
import { blueskySearchUrl, newsUrl, parseBlueskySearch, parseNews, parseReleases, parseTelegram, parseTrending } from './own'

const real = { fetch: globalThis.fetch, chrome: (globalThis as any).chrome }
/** By the start of the address, since some have the time in them. */
let answers: Record<string, unknown>
let asked: { url: string; init?: RequestInit }[]

beforeEach(() => {
  answers = {}
  asked = []
  ;(globalThis as any).chrome = { permissions: { contains: async () => true } }
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push({ url, init })
    const key = Object.keys(answers).find((start) => url.startsWith(start))
    const answer = key === undefined ? 404 : answers[key]
    if (typeof answer === 'number') return new Response('', { status: answer })
    return new Response(typeof answer === 'string' ? answer : JSON.stringify(answer))
  }) as unknown as typeof fetch
})
afterEach(() => {
  globalThis.fetch = real.fetch
  ;(globalThis as any).chrome = real.chrome
})

const failure = (work: Promise<unknown>) => work.then(() => 'none', (error) => (error instanceof FeedError ? error.code : String(error)))

const NEWS = `<?xml version="1.0"?><rss version="2.0"><channel><title>"Anthropic when:7d" - Google News</title><link>https://news.google.com/search</link>
<item><title>Anthropic opens an office in Bengaluru - The Harbour Times</title><link>https://news.google.com/rss/articles/CBMiA?oc=5</link><guid isPermaLink="false">CBMiA</guid><pubDate>Wed, 30 Dec 2026 10:00:00 GMT</pubDate><description>&lt;a href="https://news.google.com/rss/articles/CBMiA"&gt;Anthropic opens&lt;/a&gt;</description><source url="https://harbour.example">The Harbour Times</source></item>
<item><title>Anthropic opens an office in Bengaluru - Another Paper</title><link>https://news.google.com/rss/articles/CBMiB?oc=5</link><guid isPermaLink="false">CBMiB</guid><pubDate>Wed, 30 Dec 2026 11:00:00 GMT</pubDate><source url="https://another.example">Another Paper</source></item>
<item><title>AT&amp;T and Anthropic - a deal - Wire &amp; Co</title><link>https://news.google.com/rss/articles/CBMiC?oc=5</link><guid isPermaLink="false">CBMiC</guid><pubDate>Tue, 29 Dec 2026 11:00:00 GMT</pubDate><source url="https://wire.example">Wire &amp; Co</source></item>
</channel></rss>`

const skyPost = (rkey: string, more: object = {}, author: object = {}) => ({
  uri: `at://did:plc:abc/app.bsky.feed.post/${rkey}`,
  author: { did: 'did:plc:abc', handle: 'ana.example', displayName: 'Ana', ...author },
  record: { text: `Post ${rkey}`, createdAt: '2026-12-30T09:00:00.000Z' },
  likeCount: 1451,
  indexedAt: '2026-12-30T09:00:01.000Z',
  ...more,
})

describe('followed words', () => {
  test('a phrase is asked for as one, in the edition of the browser', () => {
    const news = new URL(newsUrl('Claude Code', 'en-IN')).searchParams
    expect([news.get('q'), news.get('hl'), news.get('gl'), news.get('ceid')]).toEqual(['"Claude Code" when:7d', 'en-IN', 'IN', 'IN:en'])
    const other = new URL(newsUrl('Anthropic', 'xx')).searchParams
    expect([other.get('q'), other.get('ceid')]).toEqual(['Anthropic when:7d', 'US:en'])
    const sky = new URL(blueskySearchUrl('Claude Code', Date.parse('2026-12-31T00:00:00Z'))).searchParams
    expect([sky.get('q'), sky.get('since'), sky.get('sort')]).toEqual(['"Claude Code"', '2026-12-28T00:00:00.000Z', 'top'])
  })

  test('news has its headline apart from its publisher, and the same headline once', () => {
    expect(parseNews(NEWS, 'Anthropic').map(({ text, by, id }) => [text, by, id])).toEqual([
      ['Anthropic opens an office in Bengaluru', 'The Harbour Times', 'CBMiA'],
      ['AT&T and Anthropic - a deal', 'Wire & Co', 'CBMiC'],
    ])
  })

  test('answers, adult posts and authors who ask not to be shown are left out', () => {
    const posts = parseBlueskySearch({
      posts: [
        skyPost('1'),
        skyPost('2', { record: { text: 'An answer', createdAt: '2026-12-30T09:00:00Z', reply: {} } }),
        skyPost('3', { labels: [{ val: 'porn' }] }),
        skyPost('4', {}, { labels: [{ val: '!no-unauthenticated' }] }),
      ],
    })
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({ id: 'did:plc:abc/1', site: 'bluesky', by: 'Ana', facts: '1,451 likes', url: 'https://bsky.app/profile/ana.example/post/1' })
  })

  test('both are read as one source, without cookies, and one that fails is told', async () => {
    answers = { 'https://news.google.com/rss/search': NEWS, 'https://api.bsky.app/': { posts: [skyPost('1')] } }
    const both = await fetchSource({ site: 'words', handle: 'Anthropic' })
    expect(both.posts.map(({ site }) => site)).toEqual(['news', 'news', 'bluesky'])
    expect(both.missed).toEqual([])
    expect(asked.every(({ init }) => init?.credentials === 'omit' && Object.keys(init?.headers ?? {}).join() === 'accept')).toBe(true)
    answers['https://api.bsky.app/'] = 403
    const one = await fetchSource({ site: 'words', handle: 'Anthropic' })
    expect([one.posts.length, one.missed]).toEqual([2, ['Bluesky']])
    answers['https://news.google.com/rss/search'] = 429
    expect(await failure(fetchSource({ site: 'words', handle: 'Anthropic' }))).toBe('rate-limited')
  })
})

test('Hacker News gives points, the discussion and the top comments', async () => {
  const item = 'https://hacker-news.firebaseio.com/v0/item/'
  answers = {
    'https://hacker-news.firebaseio.com/v0/topstories.json': [1, 2, 3, 4],
    [`${item}11.json`]: { id: 11, by: 'ana', type: 'comment', text: 'It&#x27;s <i>good</i>.<p>See <a href="https:&#x2F;&#x2F;example.com&#x2F;a&#x2F;long" rel="nofollow">https:&#x2F;&#x2F;example.com&#x2F;a...</a>' },
    [`${item}12.json`]: { id: 12, deleted: true, type: 'comment' },
    [`${item}1.json`]: { id: 1, type: 'story', by: 'x', title: 'A floating library', url: 'https://www.news.example/library', score: 312, descendants: 120, time: 1798600000, kids: [11, 12, 13] },
    [`${item}2.json`]: { id: 2, type: 'story', by: 'y', title: 'Ask HN: How do you read?', text: 'I read<p>on trams.', score: 1, descendants: 0, time: 1798600100 },
    [`${item}3.json`]: { id: 3, type: 'job', title: 'Work here', time: 1798600100 },
    [`${item}4.json`]: 500,
  }
  const { posts, info } = await fetchSource({ site: 'hackernews', handle: 'top' })
  expect(info.name).toBe('Hacker News')
  expect(posts).toHaveLength(2)
  expect(posts[0]).toMatchObject({
    url: 'https://www.news.example/library',
    by: 'news.example',
    facts: '312 points',
    discussion: { url: 'https://news.ycombinator.com/item?id=1', count: 120 },
    comments: [{ by: 'ana', text: "It's good. See https://example.com/a/long" }],
    createdAtMs: 1798600000000,
  })
  // The third comment is not asked for: two are shown.
  expect(asked.some(({ url }) => url.endsWith('/13.json'))).toBe(false)
  expect(posts[1]).toMatchObject({ url: 'https://news.ycombinator.com/item?id=2', text: 'Ask HN: How do you read?\n\nI read on trams.', facts: '1 point' })
})

const RELEASES = `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/"><id>tag:github.com,2008:https://github.com/ollama/ollama/releases</id><title>Release notes from ollama</title>
<entry><id>tag:github.com,2008:Repository/1/v0.9.1</id><updated>2026-12-30T10:00:00Z</updated><link rel="alternate" type="text/html" href="https://github.com/ollama/ollama/releases/tag/v0.9.1"/><title>v0.9.1</title><content type="html">&lt;h2&gt;What's changed&lt;/h2&gt;
&lt;ul&gt;&lt;li&gt;Faster by &lt;a href="https://github.com/ana"&gt;@ana&lt;/a&gt;&lt;/li&gt;&lt;/ul&gt;</content><author><name>ana</name></author><media:thumbnail height="30" width="30" url="https://avatars.githubusercontent.com/u/1"/></entry>
<entry><id>tag:github.com,2008:Repository/1/v0.9.0</id><updated>2026-12-20T10:00:00Z</updated><link rel="alternate" type="text/html" href="https://github.com/ollama/ollama/releases/tag/v0.9.0"/><title>Ollama 0.9</title></entry></feed>`

const TRENDING = `<main><article class="Box-row">
<h2 class="h3 lh-condensed"><a data-hydro-click="{&quot;x&quot;:1}" data-view-component="true" href="/Thysrael/Horizon" class="Link"><svg><path d="M"></path></svg><span class="text-normal">Thysrael /</span> Horizon</a></h2>
<p class="col-9 color-fg-muted my-1 tmp-pr-4">Your personal AI news radar &amp; more</p>
<div class="f6"><span class="d-inline-block"><span class="repo-language-color"></span> <span itemprop="programmingLanguage">Python</span></span>
<a href="/Thysrael/Horizon/stargazers" class="Link"><svg></svg>
 21,920</a><span class="d-inline-block float-sm-right"><svg></svg>
 1,579 stars today</span></div></article>
<article class="Box-row"><h2><a href="/a/b">a / b</a></h2></article></main>`

describe('GitHub', () => {
  test('a release says which project it is of', () => {
    const posts = parseReleases(RELEASES, 'ollama/ollama')
    expect(posts.map(({ text }) => text)).toEqual(["ollama v0.9.1\n\nWhat's changed Faster by @ana", 'Ollama 0.9'])
    expect(posts[0]).toMatchObject({ site: 'github', url: 'https://github.com/ollama/ollama/releases/tag/v0.9.1' })
    expect(posts[0].image).toBeUndefined()
  })

  test('versions for trying out are left out, and a title is not said twice', () => {
    const entry = (tag: string, title: string, about: string) => `<entry><id>${tag}</id><updated>2026-12-30T10:00:00Z</updated><link rel="alternate" href="https://github.com/a/crane/releases/tag/${tag}"/><title>${title}</title><content type="html">${about}</content></entry>`
    const feed = (...entries: string[]) => `<feed xmlns="http://www.w3.org/2005/Atom"><title>x</title>${entries.join('')}</feed>`
    const early = [entry('rust-v0.181.0-alpha.34', '0.181.0-alpha.34', 'x'), entry('v0.41.0-rc1', 'v0.41.0-rc1', 'x'), entry('v0.76.0-nightly.2026', 'Nightly', 'x')]
    expect(parseReleases(feed(...early, entry('v5.27.1', 'Patch release v5.27.1', 'Patch release v5.27.1 This fixes a few things')), 'a/crane').map(({ text }) => text)).toEqual(['crane Patch release v5.27.1\n\nThis fixes a few things'])
    expect(parseReleases(feed(...early), 'a/crane').map(({ text }) => text)).toEqual(['crane 0.181.0-alpha.34\n\nx'])
    expect(parseReleases(feed(entry('v1.0-preview-of-all', 'v1', 'x'), entry('dev-tools-1.2', 'Dev tools', 'x')), 'a/crane')).toHaveLength(1)
  })

  test('trending repositories come with their stars, in order', async () => {
    answers['https://github.com/trending'] = TRENDING
    const { posts, ranked } = await fetchSource({ site: 'github', handle: 'trending' })
    expect(ranked).toBe(true)
    expect(posts[0]).toMatchObject({ url: 'https://github.com/Thysrael/Horizon', text: 'Thysrael/Horizon\n\nYour personal AI news radar & more', by: 'Python', facts: '1,579 stars today, 21,920 in all', undated: true })
    expect(posts[1]).toMatchObject({ text: 'a/b', undated: true })
    expect(posts[0].createdAtMs).toBeGreaterThan(posts[1].createdAtMs)
  })

  test('a page that changed is not taken for an empty one', () => {
    expect(() => parseTrending('<main>Something new</main>')).toThrow()
    expect(parseTrending('<main><div class="blankslate">It looks like we don’t have any trending repositories.</div></main>')).toEqual([])
  })
})

const message = (id: number, inner: string, kind = 'text_not_supported_wrap js-widget_message') =>
  `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message ${kind}" data-post="harbour/${id}" data-view="x"><div class="tgme_widget_message_bubble">${inner}<div class="tgme_widget_message_footer"><span class="tgme_widget_message_views">1.03M</span><a class="tgme_widget_message_date" href="https://t.me/harbour/${id}"><time datetime="2026-12-30T0${id}:12:00+00:00" class="time">0${id}:12</time></a></div></div></div></div>`
const CHANNEL = `<html><head><meta property="og:title" content="Harbour &amp; Co"><meta property="og:image" content="https://cdn4.telesco.pe/face.jpg"></head><body>
${message(1, '<div class="tgme_widget_message_text js-message_text" dir="auto">Channel created</div>', 'service_message js-widget_message')}
${message(2, `<a class="tgme_widget_message_photo_wrap 5" href="https://t.me/harbour/2" style="width:800px;background-image:url('https://cdn4.telesco.pe/file/a.jpg')"></a><div class="tgme_widget_message_text js-message_text" dir="auto"><i class="emoji" style="background-image:url('//telegram.org/img/emoji/40/F09F9A83.png')"><b>🚃</b></i> <b>Night trams</b><br/>start in <a href="https://news.example/tram?a=1&amp;b=2" target="_blank">January</a>, says <a href="https://t.me/other">Other</a></div>`)}
${message(3, '<time class="message_video_duration">0:12</time><div class="tgme_widget_message_text js-message_text before_footer" dir="auto">Read <a href="https://news.example/rain">news.example/rain</a></div>')}
</body></html>`

describe('Telegram', () => {
  test('a public channel gives its posts, newest first', async () => {
    answers['https://t.me/s/harbour'] = CHANNEL
    const { info, posts } = await fetchSource({ site: 'telegram', handle: 'harbour' })
    expect(info).toMatchObject({ name: 'Harbour & Co', avatar: 'https://cdn4.telesco.pe/face.jpg' })
    expect(posts.map(({ id }) => id)).toEqual(['harbour/3', 'harbour/2'])
    expect(posts[0]).toMatchObject({ text: 'Read https://news.example/rain', createdAtMs: Date.parse('2026-12-30T03:12:00Z') })
    expect(posts[0].image).toBeUndefined()
    expect(posts[1]).toMatchObject({
      text: '🚃 Night trams\nstart in January, says Other',
      image: 'https://cdn4.telesco.pe/file/a.jpg',
      link: 'https://news.example/tram?a=1&b=2',
      facts: '1.03M views',
      url: 'https://t.me/s/harbour/2',
    })
  })

  test('a page without posts is no channel', () => {
    expect(() => parseTelegram('<div class="tgme_page">Send message</div>', 'someone')).toThrow('no-feed')
  })
})
