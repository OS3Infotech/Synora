import { describe, expect, test } from 'bun:test'
import { dayKey, digestStart, pickDigest, worthShowing } from './digest'
import type { StoredPost } from './types'

const now = new Date(2026, 11, 28, 15, 0).getTime()
const hour = 3_600_000
let id = 0
const post = (source: string, hoursAgo: number, text: string, extra: Partial<StoredPost> = {}): StoredPost => {
  id++
  return { key: `rss:${id}`, id: `${id}`, site: 'rss', handle: source, source, url: `https://${source}.example/${id}`, text, createdAtMs: now - hoursAgo * hour, firstSeenAt: 0, ...extra }
}
const texts = (posts: StoredPost[]) => pickDigest(posts, now).map((item) => item.post.text)

describe('the daily digest', () => {
  test('goes back to the start of yesterday', () => {
    expect(new Date(digestStart(now)).toString()).toBe(new Date(2026, 11, 27).toString())
    expect(texts([post('a', 38, 'Yesterday morning'), post('a', 40, 'The day before'), post('a', 2, 'Today')])).toEqual(['Today', 'Yesterday morning'])
    expect(dayKey(now)).toBe('2026-12-28')
  })

  test('puts what several sources have first, told by its link or its headline', () => {
    const story = post('a', 20, 'Rocket reaches orbit on second try', { url: 'https://a.example/rocket?utm_source=rss' })
    const digest = pickDigest(
      [
        post('d', 1, 'Something newer'),
        post('b', 5, 'Second try: the rocket finally reaches orbit'),
        post('c', 3, 'Worth reading https://www.a.example/rocket/.', { site: 'bluesky' }),
        story,
      ],
      now,
    )
    expect(digest.map((item) => item.post.text)).toEqual(['Second try: the rocket finally reaches orbit', 'Something newer'])
    expect(digest[0].others.map(({ source }) => source).sort()).toEqual(['a', 'c'])
  })

  test('does not take different stories for one', () => {
    const posts = [
      post('a', 1, 'Weekly news: December 28'),
      post('b', 2, 'Weekly news: December 28'),
      post('c', 3, 'The best cameras for travel', { site: 'bluesky', text: 'https://shop.example/' }),
      post('d', 4, 'A post https://shop.example/', { site: 'bluesky' }),
      post('e', 5, 'Import AI 484: small models and big maps'),
      post('e', 6, 'Import AI 483: small models and big maps'),
    ]
    expect(pickDigest(posts, now)).toHaveLength(6)
    expect(pickDigest(posts, now).every(({ others }) => !others.length)).toBe(true)
  })

  test('gives every source a turn, the quiet ones first, and stops at ten', () => {
    const busy = Array.from({ length: 30 }, (_, index) => post('busy', index / 10, `Busy ${index}`))
    const digest = texts([...busy, post('quiet', 30, 'A long read'), post('other', 9, 'One'), post('other', 10, 'Two')])
    expect(digest).toHaveLength(10)
    expect(digest.slice(0, 5)).toEqual(['A long read', 'One', 'Busy 0', 'Two', 'Busy 1'])
  })

  test('leaves out reposts, posts with no words, and old posts without a date', () => {
    expect(
      texts([
        post('a', 1, 'Shared', { repostOf: 'someone' }),
        post('b', 1, ''),
        post('c', 1, 'Was there when followed', { undated: true }),
        post('c', 1, 'Came later', { undated: true, firstSeenAt: now - hour }),
        post('d', -5, 'From the future'),
      ]),
    ).toEqual(['Came later'])
  })

  describe('with a number for a topic', () => {
    const topics: Record<string, string | undefined> = { ai: 'AI', ai2: 'AI', india: 'India', business: 'Business' }
    const pick = (posts: StoredPost[], most: Record<string, number>) => pickDigest(posts, now, { most, topicOf: (source) => topics[source] })
    const many = (source: string, count: number) => Array.from({ length: count }, (_, index) => post(source, 1 + index / 10, `${source} ${index}`))
    const tally = (items: { post: StoredPost }[]) => Object.fromEntries(Object.entries(Object.groupBy(items, (item) => topics[item.post.source] ?? '')).map(([topic, all]) => [topic, all!.length]))
    const posts = [...many('ai', 20), ...many('ai2', 20), ...many('india', 5), ...many('business', 5), ...many('blog', 5)]

    test('is as before without any', () => {
      expect(pick(posts, {})).toEqual(pickDigest(posts, now))
    })

    test('keeps a busy topic to its number, and gives another the number it was promised', () => {
      expect(tally(pick(posts, { AI: 2 }))).toEqual({ AI: 2, India: 3, Business: 3, '': 2 })
      expect(tally(pick(posts, { AI: 2, India: 4 }))).toEqual({ AI: 2, India: 4, Business: 2, '': 2 })
      // One that has fewer leaves its places to the others.
      expect(tally(pick([...many('ai', 20), ...many('india', 2)], { India: 5 }))).toEqual({ India: 2, AI: 8 })
    })

    test('has more than ten when the numbers add up to more, and none of a topic with none', () => {
      expect(tally(pick(posts, { AI: 6, India: 4, Business: 4 }))).toEqual({ AI: 6, India: 4, Business: 4 })
      expect(tally(pick(posts, { AI: 0, '': 1 }))).toEqual({ India: 5, Business: 4, '': 1 })
    })

    test('keeps the order, and shows a story of a topic left out from the source that is not', () => {
      const story = [post('india', 3, 'Rocket reaches orbit on second try'), post('ai', 1, 'Rocket reaches orbit on second try')]
      expect(pick([...posts, ...story], { AI: 1 })[0].post.source).toBe('ai')
      const [first] = pick([...posts, ...story], { AI: 0 })
      expect(first.post.source).not.toBe('ai')
      expect(pick(story, { AI: 0 }).map((item) => [item.post.source, item.others.length])).toEqual([['india', 0]])
    })

    test('is not fooled by a topic named like something every object has, and is shown however short', () => {
      topics.odd = 'constructor'
      expect(pick(many('odd', 4), { AI: 1 })).toHaveLength(4)
      expect(worthShowing(pick(many('ai', 4), { AI: 1 }), true)).toBe(true)
      expect(worthShowing([], true)).toBe(false)
    })
  })

  test('is the same whatever was read, and is not shown for a post or two', () => {
    const posts = [post('a', 1, 'One'), post('b', 2, 'Two'), post('c', 3, 'Three')]
    expect(texts(posts.map((item) => ({ ...item, read: true })))).toEqual(texts(posts))
    expect(worthShowing(pickDigest(posts, now))).toBe(true)
    expect(worthShowing(pickDigest(posts.slice(1), now))).toBe(false)
  })
})
