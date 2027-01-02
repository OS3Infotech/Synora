/** The worker and both pages together, on a stand-in for Chrome (see fake-chrome.ts). */
import 'fake-indexeddb/auto'
import { Window } from 'happy-dom'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { fakeChrome, type Options } from './fake-chrome'

const page = new Window({ url: 'https://synora.test/', width: 1200, height: 900 })
const scope = globalThis as any
const real = { fetch: scope.fetch }
for (const name of ['window', 'document', 'HTMLElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'navigator']) {
  Object.defineProperty(scope, name, { value: name === 'window' ? page : (page as any)[name], configurable: true, writable: true })
}
// One lock at a time for each name, as the browser has it.
const locks = new Map<string, Promise<unknown>>()
Object.defineProperty(page.navigator, 'locks', {
  value: {
    request: (name: string, work: () => Promise<unknown>) => {
      const next = (locks.get(name) ?? Promise.resolve()).then(work)
      locks.set(name, next.catch(() => {}))
      return next
    },
  },
})

// There is no layout here, so everything counts as in sight.
scope.IntersectionObserver = class {
  constructor(private seen: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() {
    this.seen([{ isIntersecting: true }])
  }
  disconnect() {}
}

const options: Options = { splitView: true, allow: true }
const fake = fakeChrome(options)
scope.chrome = fake.chrome

const day = 86_400_000
const item = (id: string, title: string, at: number) =>
  `<item><guid>${id}</guid><title>${title}</title><link>https://blog.example/${id}</link><pubDate>${new Date(at).toUTCString()}</pubDate><description>About ${title}</description></item>`
const rss = (...items: string[]) => `<rss version="2.0"><channel><title>Blog</title>${items.join('')}</channel></rss>`
let web: Record<string, string>
// An address that ends in * stands for all that start so.
scope.fetch = async (url: string) => {
  const key = url in web ? url : Object.keys(web).find((item) => item.endsWith('*') && url.startsWith(item.slice(0, -1)))
  return key ? new Response(web[key]) : new Response('', { status: 404 })
}

let home: typeof import('../src/ui/home')
let panel: typeof import('../src/ui/sidepanel')
let ask: typeof import('../src/shared/messages').ask
let store: typeof import('../src/shared/store')
let root: HTMLElement

const until = async <T,>(look: () => T | Promise<T>, what = 'something'): Promise<NonNullable<T>> => {
  for (let i = 0; i < 200; i++) {
    const found = await look()
    if (found) return found as NonNullable<T>
    await Bun.sleep(10)
  }
  throw new Error(`Waited in vain for ${what}. The page:\n${root?.textContent}`)
}
const buttons = () => [...root.querySelectorAll<HTMLElement>('button, a, [role=option], label')]
/** The name a screen reader gives a button. */
const label = (el: HTMLElement) => {
  const copy = el.cloneNode(true) as HTMLElement
  copy.querySelectorAll('[aria-hidden]').forEach((hidden) => hidden.remove())
  return el.getAttribute('aria-label') ?? copy.textContent!.trim()
}
const press = async (name: string | RegExp) => {
  const button = await until(() => buttons().find((el) => (typeof name === 'string' ? label(el) === name : name.test(label(el)))), `a button named ${name}`)
  button.click()
}
const says = (text: string | RegExp) => until(() => (typeof text === 'string' ? root.textContent!.includes(text) : text.test(root.textContent!)), `the text ${text}`)
const type = async (text: string) => {
  const box = await until(() => root.querySelector<HTMLInputElement>('#command'))
  box.value = text
  box.dispatchEvent(new Event('input', { bubbles: true }))
  await until(() => root.querySelector('[role=option]'), 'the options of the box')
}
const enter = () => root.querySelector('#command')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))

beforeAll(async () => {
  await import('../src/worker')
  home = await import('../src/ui/home')
  panel = await import('../src/ui/sidepanel')
  store = await import('../src/shared/store')
  ask = (await import('../src/shared/messages')).ask
})

const { render } = await import('preact')
beforeEach(() => {
  options.splitView = true
  options.allow = true
  web = {}
  fake.prompts.length = 0
  root = document.body.appendChild(document.createElement('div'))
})
afterEach(() => {
  render(null, root)
  root.remove()
})
afterAll(() => {
  scope.fetch = real.fetch
})

const showHome = async (tabId?: number, view = 'Feed') => {
  render(<home.Home here={{ windowId: fake.main.id, tabId }} />, root)
  await until(() => root.querySelector('#command'), 'the home tab')
  await press(view)
}

test('installing it opens the home tab, pinned, and sets the checks going', async () => {
  fake.events.installed.fire({ reason: 'install' })
  await until(() => fake.main.tabs.length)
  expect(fake.main.tabs[0]).toMatchObject({ url: 'chrome-extension://synora/home.html', pinned: true, active: true })
  await until(() => fake.alarms.get('check-feeds'))
  // Nothing beyond what the manifest needs is asked for up front.
  expect(fake.prompts).toEqual([])
})

describe('the feed', () => {
  test('a pasted link is followed after one question from Chrome', async () => {
    web['https://blog.example/feed.xml'] = rss(item('1', 'Old news', Date.now() - 2 * day))
    await showHome()
    await says('Fill your feed')
    await says('Synora contacts the sites you follow')
    await type('https://blog.example/feed.xml')
    expect(root.querySelector('[role=option]')!.textContent).toContain('Follow blog.example')
    enter()
    await says('Following blog.example')
    expect(fake.prompts).toEqual([{ origins: ['https://blog.example/*', 'https://www.blog.example/*'] }])
    await until(() => root.querySelector('.post strong')?.textContent === 'Old news')
    // What was there before is not news.
    expect(fake.badge.text).toBe('')
  })

  test('a page without a feed address is looked at, and its feed is found', async () => {
    web['https://site.example/'] = '<html><link rel="alternate" type="application/rss+xml" href="https://feeds.other.example/x"></html>'
    web['https://feeds.other.example/x'] = rss(item('s1', 'From the other host', Date.now() - day))
    await showHome()
    await type('site.example')
    enter()
    // The feed is on another host, so Chrome is asked again, for that one.
    await press('Allow feeds.other.example')
    await says('Following site.example')
    expect((await store.readState()).sources.at(-1)).toMatchObject({ handle: 'https://feeds.other.example/x', url: 'https://site.example/' })
  })

  test('a link to a social profile says so, and is kept as a site', async () => {
    await showHome()
    await type('https://www.tiktok.com/@nasa')
    expect(root.querySelector('[role=option]')!.textContent).toContain("TikTok posts can't show in the feed")
    enter()
    await says('Saved @nasa · TikTok. It opens in one click from Sites.')
    expect((await store.readState()).sites.at(-1)).toMatchObject({ title: '@nasa · TikTok', url: 'https://www.tiktok.com/@nasa' })
    expect(fake.prompts).toEqual([])
  })

  test('without access nothing is read, and the link can still be kept', async () => {
    options.allow = false
    await showHome()
    await type('https://importai.substack.com/')
    enter()
    await says("Synora can't show posts from importai.substack.com on Substack")
    await press('Save as a site')
    await says('Saved importai.substack.com')
  })

  test('the background check finds new posts, counts them, and reading one takes it off', async () => {
    web['https://blog.example/feed.xml'] = rss(item('2', 'Fresh one', Date.now()), item('3', 'Fresh two', Date.now()), item('1', 'Old news', Date.now() - 2 * day))
    await store.updateState('status', (status) => Object.fromEntries(Object.entries(status).map(([key, value]) => [key, { ...value, lastCheckedAt: 1 }])))
    fake.events.alarm.fire({ name: 'check-feeds' })
    await until(() => fake.badge.text === '2', 'the badge')
    const tab = fake.main.tabs[0]
    await showHome(tab.id)
    const link = await until(() => [...root.querySelectorAll<HTMLElement>('.post-link')].find((el) => el.textContent!.includes('Fresh one')))
    link.click()
    await until(() => fake.badge.text === '1')
    // It opened beside the feed, and the feed is still in front.
    const post = fake.main.tabs.find(({ url }) => url === 'https://blog.example/2')!
    expect(post.splitViewId).toBe(tab.splitViewId)
    expect(post.splitViewId).not.toBe(-1)
    expect(tab.active).toBe(true)
    // The next one takes its place: no second tab.
    const before = fake.main.tabs.length
    ;(await until(() => [...root.querySelectorAll<HTMLElement>('.post-link')].find((el) => el.textContent!.includes('Fresh two')))).click()
    await until(() => post.url === 'https://blog.example/3')
    expect(fake.main.tabs.length).toBe(before)
    await until(() => fake.badge.text === '')
    await fake.chrome.tabs.remove(post.id)
  })

  test('the digest is above the feed, opens its posts, and stays folded for the day', async () => {
    web['https://blog.example/feed.xml'] = rss(...[2, 3, 4].map((id) => item(`${id}`, id === 2 ? 'Fresh one' : id === 3 ? 'Fresh two' : 'Fresh three', Date.now() - id * 1000)))
    web['https://feeds.other.example/x'] = rss(`<item><guid>o1</guid><title>Fresh three, seen elsewhere</title><link>https://blog.example/4?utm_source=x</link><pubDate>${new Date().toUTCString()}</pubDate></item>`)
    await store.updateState('status', (status) => Object.fromEntries(Object.entries(status).map(([key, value]) => [key, { ...value, lastCheckedAt: 1 }])))
    fake.events.alarm.fire({ name: 'check-feeds' })
    await showHome()
    await says('Top 4 since yesterday')
    const rows = () => [...root.querySelectorAll('.digest li')].map((el) => el.textContent!)
    // Two sources link to it, so it is first, and both are one click away.
    await until(() => rows()[0]?.startsWith('Fresh three'))
    expect(rows()[0]).toContain('also from')
    expect(root.querySelectorAll('.digest li')[0].querySelectorAll('a')).toHaveLength(2)

    const link = [...root.querySelectorAll<HTMLElement>('.digest-link')].find((el) => el.textContent === 'Fresh two')!
    link.click()
    const tab = await until(() => fake.main.tabs.find(({ url }) => url === 'https://blog.example/3'))
    await fake.chrome.tabs.remove(tab.id)

    await press('Hide for today')
    await until(() => root.querySelector('#digest-list')!.hasAttribute('hidden'))
    render(null, root)
    await showHome()
    await until(() => root.querySelector('#digest-list')!.hasAttribute('hidden'))
    await store.updateState('settings', (settings) => ({ ...settings, digestFolded: '2020-01-01' }))
    await until(() => !root.querySelector('#digest-list')!.hasAttribute('hidden'))
    // Turned off in the settings, it is gone, and it is not in the way for the tests below.
    await store.updateState('settings', (settings) => ({ ...settings, digest: false }))
    await until(() => !root.querySelector('.digest'))
    await ask('read', {})
  })

  test('a post without a date keeps the time it was first seen', async () => {
    const { mergePosts, listPosts } = await import('../src/shared/posts-db')
    const undated = (at: number) => ({ id: 'u', site: 'rss' as const, handle: 'u', url: 'https://u.example/1', text: 'No date', createdAtMs: at, undated: true })
    await mergePosts('u', [undated(1000)], { now: 1000, initial: true, max: 100 })
    await mergePosts('u', [undated(9000)], { now: 9000, initial: false, max: 100 })
    expect((await listPosts([{ key: 'u' }]))[0].createdAtMs).toBe(1000)
  })

  test('without Split View posts share one reading tab', async () => {
    options.splitView = false
    const { createSplit } = fake.chrome.tabs
    delete fake.chrome.tabs.createSplit
    await showHome(fake.main.tabs[0].id)
    const click = async (title: string) => (await until(() => [...root.querySelectorAll<HTMLElement>('.post-link')].find((el) => el.textContent!.includes(title)))).click()
    const before = fake.main.tabs.length
    await click('Fresh one')
    await until(() => fake.main.tabs.length === before + 1)
    const reading = fake.main.tabs.at(-1)!
    await until(() => reading.active)
    await Bun.sleep(30)
    await click('Fresh two')
    await until(() => reading.url === 'https://blog.example/3')
    expect(fake.main.tabs.length).toBe(before + 1)
    await fake.chrome.tabs.remove(reading.id)
    fake.chrome.tabs.createSplit = createSplit
  })

  test('posts are saved, and found by their words', async () => {
    await showHome()
    await says('Fresh one')
    const post = await until(() => [...root.querySelectorAll('.post')].find((el) => el.textContent!.includes('Fresh one')))
    post.querySelector<HTMLElement>('[aria-label="Save for later"]')!.click()
    await until(() => root.querySelector('[aria-label="Remove from saved"]'))
    await type('two blog')
    await press(/^Show 1 post with/)
    await until(() => root.querySelectorAll('.post').length === 1)
    expect(root.querySelector('.post strong')!.textContent).toBe('Fresh two')
  })

  test('the keyboard goes through the posts', async () => {
    await showHome()
    await says('Fresh one')
    const key = (name: string) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))
    // The keys work once the page has settled.
    await Bun.sleep(50)
    key('j')
    const first = document.activeElement!
    expect(first.className).toBe('post-link')
    key('j')
    expect(document.activeElement).not.toBe(first)
    key('k')
    expect(document.activeElement).toBe(first)
    key('/')
    expect(document.activeElement!.id).toBe('command')
  })

  test('a source that stops answering says so, and unfollowing takes its posts and its access away', async () => {
    web = {}
    await store.updateState('status', (status) => Object.fromEntries(Object.entries(status).map(([key, value]) => [key, { ...value, lastCheckedAt: 1 }])))
    fake.events.alarm.fire({ name: 'check-feeds' })
    await until(async () => (await store.readState()).status['rss:https://blog.example/feed.xml'].error === 'not-found')
    await showHome()
    await press('BlogHas a problem')
    await says('The last check didn’t work.')
    await press('Stop following')
    await says('You no longer follow Blog.')
    expect((await store.readState()).sources.map(({ handle }) => handle)).toEqual(['https://feeds.other.example/x'])
    expect(fake.held.origins.has('https://blog.example/*')).toBe(false)
    expect(fake.held.origins.has('https://www.blog.example/*')).toBe(false)
    await until(() => !root.textContent!.includes('Old news'))
  })
})

describe('topics', () => {
  test('can be added at any time, and let go again', async () => {
    const before = (await store.readState()).sources.length
    await showHome(undefined, 'Discover')
    await press(/^Security/)
    await says('Following 3 sources on Security.')
    expect(fake.prompts.length).toBeGreaterThan(0)
    await press(/^Science/)
    await says('Following 3 sources on Science.')
    await until(() => buttons().filter((el) => ['Security', 'Science'].includes(label(el))).length === 2, 'both topics beside the feed')
    await press('Stop following Security')
    await says('You no longer follow the sources on Security.')
    await press('Stop following Science')
    await until(async () => (await store.readState()).sources.length === before)
    expect(fake.held.origins.has('https://krebsonsecurity.com/*')).toBe(false)
    await press('Add topics')
    await says('Topics for your feed')
  })
})

describe('followed words and the other sources', () => {
  const news = (...titles: string[]) =>
    `<rss><channel><title>Google News</title>${titles.map((title, index) => `<item><title>${title} - The Paper</title><link>https://news.google.com/rss/articles/${title.length}${index}</link><guid>${title}</guid><pubDate>${new Date(Date.now() - (index + 1) * 3_600_000).toUTCString()}</pubDate><source url="https://paper.example">The Paper</source></item>`).join('')}</channel></rss>`
  const sky = JSON.stringify({
    posts: [{ uri: 'at://did:plc:abc/app.bsky.feed.post/1', author: { did: 'did:plc:abc', handle: 'ana.example', displayName: 'Ana' }, record: { text: 'Harbour cranes are lovely', createdAt: new Date().toISOString() }, likeCount: 12, indexedAt: new Date().toISOString() }],
  })
  const due = (key: string) => store.updateState('status', (status) => ({ ...status, [key]: { ...status[key], lastCheckedAt: 1 } }))
  const followed = async (key: string) => (await store.readState()).sources.find((source) => source.key === key)

  test('words are followed from Discover, which says where they are sent, and can be named and let go', async () => {
    web['https://news.google.com/rss/search?q=Harbour+when*'] = news('Harbour gets a crane')
    web['https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=Harbour*'] = sky
    await showHome(undefined, 'Discover')
    await says('Synora sends the words to Google News and Bluesky')
    const box = await until(() => root.querySelector<HTMLInputElement>('.words input'))
    box.value = 'Harbour'
    box.dispatchEvent(new Event('input', { bubbles: true }))
    root.querySelector('.words')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await says('Following “Harbour”. Its latest 2 posts are in your feed.')
    expect(fake.prompts).toEqual([{ origins: ['https://news.google.com/*', 'https://api.bsky.app/*'] }])
    await press('Feed')
    const posts = () => [...root.querySelectorAll('.post')].map((el) => el.textContent!)
    await until(() => posts().some((text) => text.includes('Harbour gets a crane') && text.includes('The Paper · News')))
    expect(posts().some((text) => text.includes('Harbour cranes are lovely') && text.includes('Ana · Bluesky') && text.includes('12 likes'))).toBe(true)
    // The app a post is from is told by its logo too, and by the logo's name where its source does not say it.
    const mark = (words: string) => [...root.querySelectorAll('.post')].find((el) => el.textContent!.includes(words))!.querySelector('header .mark')!
    expect(mark('Harbour cranes are lovely').querySelector('img')?.getAttribute('src')).toBe('/logos/bluesky.svg')
    expect(mark('Harbour cranes are lovely').querySelector('img')?.getAttribute('alt')).toBe('Bluesky')
    expect(mark('Harbour gets a crane').querySelector('img')).toBeNull()

    // Something older than the newest is news too, the first time it is found; and what did not answer is told.
    web['https://news.google.com/rss/search?q=Harbour+when*'] = news('Harbour gets a crane', 'Harbour master retires')
    delete web['https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=Harbour*']
    await due('words:harbour')
    fake.events.alarm.fire({ name: 'check-feeds' })
    await until(() => [...root.querySelectorAll('.post[data-unread]')].some((el) => el.textContent!.includes('Harbour master retires')), 'the new post')
    await press(/^“Harbour”1?$/)
    await says('Bluesky did not answer the last check.')
    const name = await until(() => root.querySelector<HTMLInputElement>('.source-details input'))
    name.value = 'The harbour'
    name.dispatchEvent(new Event('change', { bubbles: true }))
    await until(() => root.querySelector('#feed-title')?.textContent === 'The harbour', 'its new name')
    await press('Stop following')
    await says('You no longer follow The harbour.')
    expect(fake.held.origins.has('https://news.google.com/*')).toBe(false)
    expect(fake.held.origins.has('https://api.bsky.app/*')).toBe(false)
    await ask('read', {})
  })

  test('words are offered in the box at the top too, after the search', async () => {
    await showHome()
    await type('open harbour data')
    const options = [...root.querySelectorAll('[role=option]')].map((el) => el.textContent!)
    expect(options[0]).toStartWith('Search Google for')
    expect(options[1]).toContain('Follow “open harbour data”')
    expect(options[1]).toContain('Synora sends the words to Google News and Bluesky')
    ;[...root.querySelectorAll<HTMLElement>('[role=option]')][1].click()
    await says('Neither Google News nor Bluesky answered')
    expect(await followed('words:open harbour data')).toBeUndefined()
  })

  test('Hacker News shows points and comments, and takes the place of its plain feed', async () => {
    const plain = 'https://news.ycombinator.com/rss'
    web[plain] = rss(item('hn', 'The plain feed', Date.now()))
    fake.held.origins.add('https://news.ycombinator.com/*')
    await ask('follow', { link: { kind: 'feed', target: { site: 'rss', handle: plain }, label: '', siteName: '', url: plain, pasted: plain, origins: [] } })
    expect(await followed(`rss:${plain}`)).toBeDefined()
    const api = 'https://hacker-news.firebaseio.com/v0'
    web[`${api}/topstories.json`] = '[1]'
    web[`${api}/item/1.json`] = JSON.stringify({ id: 1, type: 'story', by: 'x', title: 'A floating library', url: 'https://library.example/a', score: 312, descendants: 120, time: Math.floor(Date.now() / 1000), kids: [2] })
    web[`${api}/item/2.json`] = JSON.stringify({ id: 2, type: 'comment', by: 'reader', text: 'I went on Monday.' })
    await showHome(undefined, 'Discover')
    await press(/^Hacker News/)
    await says('Following Hacker News.')
    await until(async () => !(await followed(`rss:${plain}`)), 'the plain feed to go')
    expect(fake.held.origins.has('https://news.ycombinator.com/*')).toBe(false)
    await press('Feed')
    const post = await until(() => [...root.querySelectorAll('.post')].find((el) => el.textContent!.includes('A floating library')))
    expect(post.textContent).toContain('312 points')
    expect(post.querySelector('.comments')!.textContent).toBe('reader I went on Monday.')
    ;[...post.querySelectorAll<HTMLElement>('a')].find((el) => el.textContent === '120 comments')!.click()
    const tab = await until(() => fake.main.tabs.find(({ url }) => url === 'https://news.ycombinator.com/item?id=1'))
    await fake.chrome.tabs.remove(tab.id)
  })

  test('a source shows only what reached the number, and one that gets there later is news', async () => {
    const api = 'https://hacker-news.firebaseio.com/v0'
    const story = (id: number, title: string, score: number) => {
      web[`${api}/item/${id}.json`] = JSON.stringify({ id, type: 'story', by: 'x', title, url: `https://hn.example/${id}`, score, descendants: 0, time: Math.floor(Date.now() / 1000) - id * 60 })
    }
    const shows = () => [...root.querySelectorAll('.post strong')].map((el) => el.textContent)
    const check = async () => {
      await due('hackernews:top')
      fake.events.alarm.fire({ name: 'check-feeds' })
    }
    const set = async (value: string) => {
      const box = await until(() => root.querySelector<HTMLInputElement>('.min-score input'), 'the box for a number')
      box.value = value
      box.dispatchEvent(new Event('change', { bubbles: true }))
    }
    // The story of the test before is still there, with 312 points.
    web[`${api}/topstories.json`] = '[1,2,3]'
    story(1, 'A floating library', 312)
    story(2, 'A slow start', 12)
    story(3, 'Hardly anyone', 3)
    await check()
    await until(() => fake.badge.text === '2', 'both new ones on the badge')
    await showHome()
    await press(/^Hacker News\d?$/)
    await until(() => shows().length === 3)

    await set('100')
    await until(() => shows().length === 1, 'the others to go')
    expect(shows()).toEqual(['A floating library'])
    await says('2 posts with fewer than 100 points are left out.')
    await until(() => fake.badge.text === '', 'the badge to leave them out too')
    // That everything was read does not go for what was not shown.
    await press('Feed')
    expect(root.querySelector('.feed')!.textContent).not.toContain('A slow start')
    await ask('read', {})

    story(2, 'A slow start', 140)
    await check()
    await until(() => fake.badge.text === '1', 'the one that got there')
    await press(/^Hacker News\d?$/)
    await until(() => shows().includes('A slow start'))
    expect(root.querySelector('.post[data-unread]')!.textContent).toContain('A slow start')
    // It stays when it falls back a little, and is not news again.
    await ask('read', {})
    story(2, 'A slow start', 97)
    await check()
    await until(() => root.textContent!.includes('97 points'), 'its new points')
    expect(shows()).toContain('A slow start')
    expect(fake.badge.text).toBe('')

    await set('1000')
    await says('None of its posts has 1,000 points yet.')
    await set('')
    await until(() => shows().length === 3, 'all of them again')
    // Hardly anyone was never shown as read, so it still counts as new.
    await until(() => fake.badge.text === '1')
    await ask('read', {})
  })

  test('the number is set for every source that has one in the settings, which say where it works', async () => {
    await showHome()
    await press('Settings')
    await says('Blogs, newsletters, news and GitHub releases do not tell how popular a post is')
    const boxes = () => [...root.querySelectorAll<HTMLInputElement>('dialog input[type=number]')]
    await until(() => boxes().length === 1)
    expect(boxes()[0].getAttribute('aria-label')).toBe('Fewest points for a post of Hacker News')
    boxes()[0].value = '50'
    boxes()[0].dispatchEvent(new Event('change', { bubbles: true }))
    await until(async () => (await followed('hackernews:top'))?.minScore === 50)
    boxes()[0].value = ''
    boxes()[0].dispatchEvent(new Event('change', { bubbles: true }))
    await until(async () => (await followed('hackernews:top'))?.minScore === undefined)
  })

  test('the digest takes as many stories from a topic as was chosen', async () => {
    await store.updateState('settings', (settings) => ({ ...settings, digest: true }))
    await showHome()
    const rows = () => root.querySelectorAll('.digest li').length
    const all = await until(rows, 'the digest')
    expect(all).toBeGreaterThan(2)
    await press('Settings')
    const choose = async (value: string) => {
      const select = await until(() => [...root.querySelectorAll<HTMLElement>('.topic-limits label')].find((el) => el.textContent!.startsWith('Developers'))?.querySelector('select'), 'the topic of Hacker News')
      select.value = value
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
    await choose('1')
    await until(() => rows() === all - 2, 'one story of Hacker News')
    expect((await store.readState()).settings.digestLimits).toEqual({ Developers: 1 })
    await choose('')
    await until(() => rows() === all)
    expect((await store.readState()).settings.digestLimits).toEqual({})
    await store.updateState('settings', (settings) => ({ ...settings, digest: false }))
  })

  test('a project on GitHub and a Telegram channel are followed by their links', async () => {
    web['https://github.com/ana/crane/releases.atom'] = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Release notes from crane</title><entry><id>r1</id><updated>${new Date().toISOString()}</updated><link rel="alternate" href="https://github.com/ana/crane/releases/tag/v2"/><title>v2</title></entry></feed>`
    web['https://t.me/s/harbour'] = `<meta property="og:title" content="Harbour"><div class="tgme_widget_message js-widget_message" data-post="harbour/1"><div class="tgme_widget_message_text js-message_text" dir="auto">The ferry is late</div><time datetime="${new Date().toISOString()}"></time></div>`
    web['https://t.me/s/some_person'] = '<div class="tgme_page">Send message</div>'
    await showHome()
    await type('github.com/ana/crane')
    expect(root.querySelector('[role=option]')!.textContent).toContain('Follow ana/crane releases')
    enter()
    await says('Following ana/crane releases. Its latest 1 post is in your feed.')
    await says('crane v2')
    await type('t.me/harbour')
    enter()
    await says('Following @harbour on Telegram.')
    await says('The ferry is late')
    await type('t.me/some_person')
    enter()
    await says('Only public Telegram channels do')
    for (const key of ['github:ana/crane', 'telegram:harbour', 'hackernews:top']) await ask('unfollow', { key })
  })
})

test('the colours are chosen in the settings', async () => {
  await showHome()
  await press('Settings')
  const violet = await until(() => root.querySelector<HTMLInputElement>('input[value=violet]'))
  violet.click()
  await until(() => document.documentElement.dataset.accent === 'violet')
  root.querySelector<HTMLInputElement>('input[value=mint]')!.click()
  await until(() => document.documentElement.dataset.accent === 'mint')
})

describe('the overview', () => {
  const updateBack = async () => {
    await store.updateState('workspaces', (all) => all.filter(({ id }) => id !== 'social-feeds'))
  }
  const cards = () => [...root.querySelectorAll<HTMLElement>('.card')].filter((card) => !card.hidden)
  const card = (name: string) => cards().find((item) => item.querySelector('h3')!.title === name)!
  const frames = () => cards().flatMap((item) => [...item.querySelectorAll('iframe')].filter((frame) => !frame.hidden).map((frame) => frame.getAttribute('src')))
  const chip = async (name: string) => (await until(() => [...root.querySelectorAll<HTMLElement>('.chip')].find((el) => label(el) === name), `the filter ${name}`)).click()

  test('is the first thing shown, and starts with a list in one click', async () => {
    render(<home.Home here={{ windowId: fake.main.id }} />, root)
    await until(() => root.querySelector('.overview:not([hidden])'), 'the overview')
    await press(/^AI companies/)
    await until(() => frames().length === 18, 'the frames')
    expect(frames()).toContain('https://syndication.twitter.com/srv/timeline-profile/screen-name/OpenAI')
    // The sites are shown as they are: Synora asks for no access to them.
    expect(fake.prompts).toEqual([])
    expect(cards()[0].textContent).toContain('Blogs and newsletters')
  })

  test('has one card for a name, with each of its accounts a click away', async () => {
    await showHome(undefined, 'Overview')
    const frame = await until(() => card('OpenAI')?.querySelector('iframe'))
    await press('OpenAI on Instagram')
    await until(() => frames().includes('https://www.instagram.com/openai/embed/'))
    await until(() => frames().length === 18, 'the other frames')
    await press('OpenAI on LinkedIn')
    await until(() => card('OpenAI').textContent!.includes('LinkedIn doesn’t let other pages show these posts'))
    // Going back to one that was loaded does not load it again.
    await press('OpenAI on X')
    await until(() => frames().length === 18)
    expect([...card('OpenAI').querySelectorAll('iframe')].find((item) => !item.hidden)).toBe(frame)
  })

  test('takes the other lists, and is narrowed to one site and one list', async () => {
    await showHome(undefined, 'Overview')
    await press('Add accounts')
    await press(/^Everyone on AI/)
    await says('Everyone on AI: 81 names on your overview.')
    await press('Overview')
    await until(() => cards().length === 82)
    await chip('Instagram')
    await until(() => cards().length === 21 && frames().length === 21)
    expect(frames().every((src) => src!.startsWith('https://www.instagram.com/'))).toBe(true)
    await chip('Leaders')
    await until(() => cards().length === 1)
    await chip('All sites')
    await until(() => cards().length === 17)
    await chip('Reddit')
    await chip('Everyone')
    await until(() => cards().length === 9)
    await chip('All sites')
    const frame = card('OpenAI').querySelector('iframe')
    await press('Feed')
    await until(() => root.querySelector<HTMLElement>('.overview')!.hidden)
    await press('Overview')
    expect(card('OpenAI').querySelector('iframe')).toBe(frame)
  })

  test('shows Staying Ahead by its own page', async () => {
    await showHome(undefined, 'Overview')
    await chip('AI news')
    await until(() => cards().length === 1)
    await until(() => frames().length === 1, 'its page')
    expect(frames()).toEqual(['https://stayingahead.ai/daily-ai-updates'])
  })

  test('has a way to sign in on each social site, and opens the feeds together after it', async () => {
    const tab = await fake.chrome.tabs.create({ url: 'chrome-extension://synora/home.html', windowId: fake.main.id })
    await showHome(tab.id, 'Overview')
    await press('Sign in to LinkedIn')
    const page = await until(() => fake.main.tabs.find(({ url }) => url === 'https://www.linkedin.com/login'))
    expect(page.splitViewId).toBe(fake.main.tabs.find(({ id }) => id === tab.id)!.splitViewId)
    await until(() => buttons().some((el) => label(el) === 'Open my LinkedIn feed'))
    await fake.chrome.tabs.remove([page.id])
    await press('Sign in to X')
    await press('Open all together')
    await until(() => ['https://x.com/home', 'https://www.linkedin.com/feed/'].every((url) => fake.main.tabs.some((item) => item.url === url)), 'both feeds')
    expect((await store.readState()).workspaces.filter(({ id }) => id === 'social-feeds')).toHaveLength(1)
    await until(() => [...fake.groups.values()].some((group: any) => group.title === 'My social feeds'), 'their group')
    await ask('closeWorkspace', { id: 'social-feeds' })
    await updateBack()
    await fake.chrome.tabs.remove(fake.main.tabs.filter(({ url }) => /x\.com|linkedin\.com/.test(url)).map(({ id }) => id).concat(tab.id))
    fake.groups.clear()
  })

  test('marks each app with its own logo where that comes with Synora, and otherwise with a letter or the icon of Chrome', async () => {
    await showHome(undefined, 'Overview')
    const marks = () => [...root.querySelectorAll('.social li')].map((el) => el.querySelector('.mark img, img.mark')?.getAttribute('src') ?? el.querySelector('.mark')!.textContent)
    await until(() => marks().length === 4, 'the four sites')
    expect(marks()).toEqual(['/logos/x.svg', 'L', 'I', 'R'])
    await press('Show each site’s own icon')
    expect(fake.prompts).toEqual([{ permissions: ['favicon'] }])
    await until(() => String(marks()[1]).startsWith('/_favicon/'), 'the icon of LinkedIn')
    expect(marks()[0]).toBe('/logos/x.svg')
    expect(buttons().some((el) => label(el) === 'Show each site’s own icon')).toBe(false)
    await fake.chrome.permissions.remove({ permissions: ['favicon'] })
    await store.updateState('settings', (settings) => ({ ...settings, siteIcons: false }))
  })

  test('takes a pasted profile, once, and lets it go', async () => {
    const before = (await store.readState()).accounts.length
    await showHome(undefined, 'Overview')
    await type('https://www.instagram.com/nasa/')
    expect(root.querySelector('[role=option]')!.textContent).toContain('Show @nasa · Instagram on the overview')
    enter()
    await says('@nasa on Instagram is on the overview.')
    await until(() => frames().includes('https://www.instagram.com/nasa/embed/'))
    await type('instagram.com/NASA')
    enter()
    await says('is already on the overview.')
    await chip('Others')
    await until(() => cards().length === 1)
    await press('Remove @nasa')
    await until(() => !frames().includes('https://www.instagram.com/nasa/embed/'))
    expect((await store.readState()).accounts).toHaveLength(before)
  })

  test('opens posts on LinkedIn beside Synora', async () => {
    const tab = await fake.chrome.tabs.create({ url: 'chrome-extension://synora/home.html', windowId: fake.main.id })
    await showHome(tab.id, 'Overview')
    await chip('LinkedIn')
    ;(await until(() => card('OpenAI')?.querySelector<HTMLElement>('.card-note button'))).click()
    const posts = await until(() => fake.main.tabs.find(({ url }) => url === 'https://www.linkedin.com/company/openai/posts/'))
    expect(posts.splitViewId).toBe(fake.main.tabs.find(({ id }) => id === tab.id)!.splitViewId)
    await fake.chrome.tabs.remove([posts.id, tab.id])
  })
})

test('a site that sends Synora on to its address without www is asked for by name', async () => {
  const { fetchSource } = await import('../src/feed/fetch')
  fake.held.origins.add('https://www.moved.example/*')
  const { fetch } = scope
  // Chrome fails the whole request when it is sent on to a site Synora may not read.
  scope.fetch = async () => Promise.reject(new TypeError('Failed to fetch'))
  const failed = await fetchSource({ site: 'rss', handle: 'https://www.moved.example/feed' }).catch((error) => error)
  expect(failed).toMatchObject({ code: 'permission', origin: 'https://moved.example/*' })
  fake.held.origins.add('https://moved.example/*')
  expect(await fetchSource({ site: 'rss', handle: 'https://www.moved.example/feed' }).catch((error) => error)).toMatchObject({ code: 'unreachable' })
  scope.fetch = fetch
})

describe('workspaces', () => {
  const urls = () => fake.main.tabs.map(({ url }) => new URL(url).hostname)

  test('open as Split View pairs in a named group, and a second click goes back to them', async () => {
    await showHome(undefined, 'Sites')
    await press(/Morning AI/)
    await press(/Morning AI ?Opens 4 sites/)
    await until(() => fake.groups.size === 1 && fake.main.tabs.filter(({ splitViewId }) => splitViewId !== -1).length === 4, 'four paired tabs')
    const [group] = fake.groups.values()
    await until(() => (group as any).title === 'Morning AI')
    const tabs = fake.main.tabs.filter(({ groupId }) => groupId === group.id)
    expect(tabs.map(({ url }) => new URL(url).hostname)).toEqual(['chatgpt.com', 'claude.ai', 'gemini.google.com', 'www.perplexity.ai'])
    expect(tabs[0].splitViewId).toBe(tabs[1].splitViewId)
    expect(tabs[2].splitViewId).toBe(tabs[3].splitViewId)
    expect(tabs[0].splitViewId).not.toBe(tabs[2].splitViewId)
    await until(() => tabs[0].active)

    const count = urls().length
    await says('Open. Go to it')
    await press(/Morning AI ?Open\. Go to it/)
    await Bun.sleep(80)
    expect(urls().length).toBe(count)
  })

  test('a closed site comes back into its pair', async () => {
    const claude = fake.main.tabs.find(({ url }) => url.includes('claude.ai'))!
    await fake.chrome.tabs.remove(claude.id)
    await showHome(undefined, 'Sites')
    await press(/Morning AI ?Open\. Go to it/)
    const pair = await until(() => {
      const back = fake.main.tabs.find(({ url }) => url.includes('claude.ai'))
      return back && back.splitViewId !== -1 ? back : undefined
    }, 'the pair')
    expect(fake.main.tabs.find(({ url }) => url.includes('chatgpt.com'))!.splitViewId).toBe(pair.splitViewId)
  })

  test('opening another folds the first', async () => {
    await store.updateState('workspaces', (all) => [...all, { id: 'two', name: 'Two', layout: 'tabs', sites: [{ title: 'A', url: 'https://a.example/' }] }])
    await showHome(undefined, 'Sites')
    await press(/Two ?Opens 1 site/)
    await until(() => [...fake.groups.values()].some(({ title, collapsed }) => title === 'Morning AI' && collapsed))
    expect([...fake.groups.values()].find(({ title }) => title === 'Two')!.collapsed).toBe(false)
  })

  test('closing one closes its tabs and no others', async () => {
    await showHome(undefined, 'Sites')
    await press('Close the tabs of Two')
    await until(() => !urls().includes('a.example'))
    expect(urls()).toContain('chatgpt.com')
  })

  test('in a Chrome without Split View they open as windows that fill the screen, and Synora says why', async () => {
    options.splitView = false
    const { createSplit } = fake.chrome.tabs
    delete fake.chrome.tabs.createSplit
    await store.updateState('workspaces', () => [{ id: 'tiled', name: 'Tiled', layout: 'split', sites: ['a', 'b', 'c'].map((name) => ({ title: name, url: `https://${name}.example/` })) }])
    Object.assign(page.screen, {})
    await showHome(undefined, 'Sites')
    await press(/Tiled ?Opens 3 sites/)
    await says('needs Chrome 155 or newer')
    const popups = [...fake.windows.values()].filter(({ type }) => type === 'popup')
    expect(popups).toHaveLength(3)
    fake.chrome.tabs.createSplit = createSplit
  })
})

test('a workspace from the open tabs says why it needs them before Chrome asks', async () => {
  await showHome(undefined, 'Sites')
  await press('New')
  await press('Use my open tabs')
  await says('needs to see the titles and addresses of your open tabs')
  await press('Not now')
  await until(() => !root.querySelector('.tabs-note'))
  expect(fake.prompts).toEqual([])
})

describe('the side panel', () => {
  test('goes back to a site that is open instead of opening it again', async () => {
    render(<panel.SidePanel here={{ windowId: fake.main.id }} />, root)
    await until(() => root.querySelector('.sites'))
    const before = fake.main.tabs.length
    await press('YouTube')
    await until(() => fake.main.tabs.length === before + 1)
    await until(() => root.querySelector('.open-now')?.textContent?.includes('YouTube'))
    await fake.chrome.tabs.update(fake.main.tabs[0].id, { active: true })
    const youtube = fake.main.tabs.find(({ url }) => url.includes('youtube.com'))!
    buttons().find((el) => el.className === 'site' && label(el) === 'YouTube')!.click()
    await until(() => youtube.active)
    expect(fake.main.tabs.length).toBe(before + 1)
  })

  test('opens a site beside the page in front', async () => {
    render(<panel.SidePanel here={{ windowId: fake.main.id }} />, root)
    const youtube = fake.main.tabs.find(({ url }) => url.includes('youtube.com'))!
    await press('Open LinkedIn beside this page')
    const linkedin = await until(() => fake.main.tabs.find(({ url }) => url.includes('linkedin.com')))
    expect(linkedin.splitViewId).toBe(youtube.splitViewId)
  })

  test('adds the page in front, once Chrome lets it see which one it is', async () => {
    render(<panel.SidePanel here={{ windowId: fake.main.id }} />, root)
    await fake.chrome.tabs.create({ url: 'https://www.linkedin.com/in/some-one/', windowId: fake.main.id })
    await press('Add this page')
    // Synora says why first; Chrome asks only after that.
    await says('needs to see the titles and addresses of your open tabs')
    expect(fake.prompts).toEqual([])
    await press('Continue')
    await says('Show some-one · LinkedIn on Synora’s overview, or keep the page as a site?')
    expect(fake.prompts).toEqual([{ permissions: ['tabs'] }])
    await press('Save as a site')
    await until(async () => (await store.readState()).sites.at(-1)!.title === 'some-one · LinkedIn')
  })
})
