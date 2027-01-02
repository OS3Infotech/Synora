import { expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { logoOf } from './logos'
import { DEFAULT_SITES, MORE_SITES } from './sites'

const folder = join(import.meta.dir, '..', '..', 'static', 'logos')

test('an app is told by the address of a page on it', () => {
  expect(logoOf('https://www.x.com/home')?.name).toBe('X')
  expect(logoOf('https://twitter.com/someone')?.name).toBe('X')
  expect(logoOf('https://github.com/ollama/ollama/releases')?.name).toBe('GitHub')
  expect(logoOf('https://t.me/s/telegram')?.name).toBe('Telegram')
})

test('a server of Mastodon is told by what the source says it is', () => {
  expect(logoOf('https://social.example/@someone')).toBeUndefined()
  expect(logoOf('https://social.example/@someone', 'mastodon')?.name).toBe('Mastodon')
})

test('nothing else gets a logo, however much its address looks like one', () => {
  for (const url of ['https://notx.com/', 'https://x.com.example/', 'https://someone.github.io/', 'https://constructor/', 'no address', '']) expect(logoOf(url)).toBeUndefined()
  expect(logoOf('https://blog.example/', 'rss')).toBeUndefined()
  expect(logoOf('https://blog.example/', 'constructor')).toBeUndefined()
})

test('every logo is in the extension, used, unchanged, and says where it is from', () => {
  const sources = readFileSync(join(folder, 'SOURCES.md'), 'utf8')
  const used = new Set(
    [...DEFAULT_SITES, ...MORE_SITES, { url: 'https://github.com/' }].flatMap(({ url }) => logoOf(url)?.src.replace('/logos/', '') ?? []),
  )
  const files = readdirSync(folder).filter((file) => file !== 'SOURCES.md')
  expect([...used].sort()).toEqual(files.sort())
  for (const file of files) {
    expect(existsSync(join(folder, file))).toBe(true)
    const sum = new Bun.CryptoHasher('sha256').update(readFileSync(join(folder, file))).digest('hex')
    expect(sources).toContain(`\`${file}\``)
    expect(sources).toContain(sum)
  }
})
