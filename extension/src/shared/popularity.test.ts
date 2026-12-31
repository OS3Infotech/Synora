import { expect, test } from 'bun:test'
import { amount, counts, reaches, scoreOf, tidyMinScore } from './popularity'

test('numbers are read as sites write them', () => {
  const texts = ['312 points', '1,579 stars today, 21,920 in all', '2.1K views', '1.03M views', '1 point', '41 bikes', 'none', undefined]
  expect(texts.map(amount)).toEqual([312, 1579, 2100, 1_030_000, 1, 41, undefined, undefined])
})

test('a source says what it counts, or that it counts nothing', () => {
  const of = (site: any, handle = 'x') => counts({ site, handle })
  expect([of('hackernews', 'top'), of('telegram'), of('words'), of('bluesky'), of('mastodon')]).toEqual(['points', 'views', 'likes', 'likes', 'likes'])
  expect([of('github', 'trending'), of('github', 'trending/python?since=weekly'), of('github', 'trending?since=monthly')]).toEqual(['stars today', 'stars this week', 'stars this month'])
  expect([of('github', 'ollama/ollama'), of('rss'), of('medium'), of('substack'), of('wordpress')]).toEqual([undefined, undefined, undefined, undefined, undefined])
})

test('a post shows from its number on, and always when its site tells none', () => {
  expect(reaches({ score: 100 }, 100)).toBe(true)
  expect(reaches({ score: 99 }, 100)).toBe(false)
  expect(reaches({ score: 0 }, 1)).toBe(false)
  expect(reaches({ score: 0 }, undefined)).toBe(true)
  expect(reaches({}, 100)).toBe(true)
  // Kept by 0.6.0, which had no score of its own.
  expect(reaches({ facts: '99 points' }, 100)).toBe(false)
  expect(scoreOf({ facts: '9,785 in all' })).toBeUndefined()
})

test('what is typed becomes a whole number, or none', () => {
  expect(['100', ' 1,000 ', '12.9', '0', '-5', '', 'many', 50, null, {}, '9'.repeat(20)].map(tidyMinScore)).toEqual([100, 1000, 12, undefined, undefined, undefined, undefined, 50, undefined, undefined, 1_000_000_000])
})
