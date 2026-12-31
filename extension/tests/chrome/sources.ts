/**
 * Follows words, Hacker News, GitHub and Telegram for real, with the built extension in a real Chrome, and
 * prints what came of it. A site can turn GitHub's machines away, so it never fails a run, and it takes no
 * pictures: these are real people's posts. Started by hand, with "live" ticked.
 */
import { cp, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { launch } from 'puppeteer-core'
import { classifyLink, followWords, sourceOrigins, withTwins } from '../../src/shared/links'
import { newsUrl } from '../../src/feed/own'
import { MORE_SOURCES } from '../../src/shared/sites'

const root = join(import.meta.dir, '..', '..')
const work = join(root, 'chrome-test', 'sources')
await rm(work, { recursive: true, force: true })
await mkdir(work, { recursive: true })
await cp(join(root, 'dist'), work, { recursive: true })

const wanted = [
  ...['Anthropic', 'Claude Code', 'इसरो'].map(followWords),
  ...[...MORE_SOURCES.flatMap(({ links }) => links.map(({ url }) => url)), 'https://github.com/trending/python?since=weekly', 'https://news.ycombinator.com/best', 'https://news.ycombinator.com/show', 'https://t.me/telegram', 'https://t.me/durov', 'https://t.me/BotFather'].map(classifyLink),
].flatMap((link) => (link?.kind === 'feed' ? [link] : []))

const manifest = await Bun.file(join(work, 'manifest.json')).json()
manifest.host_permissions = [...new Set(wanted.flatMap(({ target }) => withTwins(sourceOrigins(target))))]
await Bun.write(join(work, 'manifest.json'), JSON.stringify(manifest))

const browser = await launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  headless: false,
  pipe: true,
  enableExtensions: [work],
  args: ['--no-sandbox', '--no-first-run', '--lang=en-US'],
})
const target = await browser.waitForTarget((item) => item.url().endsWith('/home.html'), { timeout: 20_000 })
const page = (await target.page())!
page.on('pageerror', (error) => console.log('  page error:', String(error)))
// Chrome can load the page a second time while the extension starts.
await Bun.sleep(3000)
await page.waitForSelector('#command')

for (const link of wanted) {
  const answer: any = await page.evaluate((item) => (globalThis as any).chrome.runtime.sendMessage({ name: 'follow', args: { link: item } }), link as any)
  const { ok, posts, missed, error, key } = answer?.value ?? { error: answer?.error }
  console.log(`SOURCE ${ok ? 'ok ' : 'BAD'} ${link.label} | ${ok ? `${posts} posts${missed?.length ? `, no answer from ${missed.join(', ')}` : ''}` : error}`)
  if (!ok) continue
  const kept: any[] = await page.evaluate(
    (source) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('synora', 1)
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const all = request.result.transaction('posts').objectStore('posts').index('source').getAll(source)
          all.onsuccess = () => resolve(all.result)
        }
      }),
    key,
  )
  const sites = Object.entries(Object.groupBy(kept, ({ site }) => site)).map(([site, all]) => `${site} ${all!.length}`)
  const count = (has: (post: any) => unknown) => kept.filter(has).length
  console.log(`       ${sites.join(', ')}; dated ${count(({ undated }) => !undated)}, by ${count(({ by }) => by)}, facts ${count(({ facts }) => facts)}, pictures ${count(({ image }) => image)}, with comments ${count(({ comments }) => comments?.length)}, no words ${count(({ text }) => !text)}`)
  for (const post of kept.sort((a, b) => b.createdAtMs - a.createdAtMs).filter((_, index, all) => index < 2 || index === all.length - 1)) {
    const first = post.comments?.[0]
    console.log(`       ${new Date(post.createdAtMs).toISOString().slice(0, 16)} ${JSON.stringify(post.text.slice(0, 160))} | ${post.by ?? ''} | ${post.facts ?? ''} | ${post.url.slice(0, 90)}${first ? ` | ${post.discussion.count} comments, first ${first.text.length} characters` : ''}`)
  }
}
const copyright = await page.evaluate((url) => fetch(url, { credentials: 'omit' }).then((res) => res.text()).then((xml) => xml.match(/<copyright>([^<]*)/)?.[1]), newsUrl('Anthropic', 'en-US'))
console.log('GOOGLE NEWS SAYS', copyright)
// As if an hour had gone by.
await page.evaluate(async () => {
  const { storage } = (globalThis as any).chrome
  const { status } = await storage.local.get(['status'])
  for (const item of Object.values<any>(status)) item.lastCheckedAt = 1
  await storage.local.set({ status })
})
const again: any = await page.evaluate(() => (globalThis as any).chrome.runtime.sendMessage({ name: 'check', args: {} }))
console.log('SECOND CHECK', JSON.stringify(again))
const { status } = (await page.evaluate(() => (globalThis as any).chrome.storage.local.get(['status']))) as any
for (const [key, item] of Object.entries<any>(status)) if (item.error || item.missed) console.log(`       ${key}: ${item.error ?? `no answer from ${item.missed}`}`)
await browser.close()
