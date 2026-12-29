/**
 * Looks at whether X and Instagram let an extension's own page show the embeds they make for other
 * sites. It asks the real sites, so what it finds is printed and never fails a run: a site can turn
 * GitHub's machines away. Started by hand: the workflow "Extension in Chrome", with "live" ticked.
 */
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { launch } from 'puppeteer-core'
import { accountEmbed } from '../../src/shared/accounts'
import { AI_ACCOUNTS } from '../../src/shared/ai-list'

const work = join(import.meta.dir, '..', '..', 'chrome-test', 'live')
await rm(work, { recursive: true, force: true })
await mkdir(work, { recursive: true })

// Every Instagram account of the list, and a few of X, which answers only so many.
const EMBEDS = ['https://stayingahead.ai/daily-ai-updates', ...AI_ACCOUNTS.filter(({ site }, index) => site === 'instagram' || (site === 'x' && index < 6)).slice(0, 4).map((account) => accountEmbed(account)!)]
await Bun.write(
  join(work, 'manifest.json'),
  JSON.stringify({
    manifest_version: 3,
    name: 'Embeds',
    version: '1',
    background: { service_worker: 'worker.js' },
    content_security_policy: { extension_pages: "default-src 'self'; frame-src https://www.instagram.com https://syndication.twitter.com https://stayingahead.ai" },
  }),
)
await Bun.write(join(work, 'worker.js'), '')
await Bun.write(join(work, 'page.html'), `<!doctype html><title>Embeds</title>${EMBEDS.map((url) => `<iframe src="${url}" width="400" height="600"></iframe>`).join('')}`)

for (const url of EMBEDS) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } })
    console.log(url, res.status, '| x-frame-options:', res.headers.get('x-frame-options'), '| frame-ancestors:', /frame-ancestors[^;]*/.exec(res.headers.get('content-security-policy') ?? '')?.[0])
  } catch (error) {
    console.log(url, String(error))
  }
}

const browser = await launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  headless: false,
  pipe: true,
  enableExtensions: [work],
  args: ['--no-sandbox', '--no-first-run'],
})
const target = await browser.waitForTarget((item) => item.type() === 'service_worker' && item.url().endsWith('/worker.js'), { timeout: 20_000 })
const page = await browser.newPage()
page.on('console', (message) => console.log('  console:', message.text().slice(0, 300)))
await page.goto(`chrome-extension://${new URL(target.url()).host}/page.html`)
await Bun.sleep(25_000)
for (const frame of page.frames().slice(1)) {
  const text = await frame.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 900)).catch((error) => `cannot be read: ${error}`)
  console.log('FRAME', frame.url(), '\n     ', text)
}
await browser.close()
