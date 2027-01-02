/**
 * Runs the built extension in a real Chrome, against made-up sites on this machine, and takes pictures.
 * It is meant for GitHub's machines (.github/workflows/extension.yml): it wants a screen of its own.
 *
 *   CHROME_PATH=/path/to/chrome bun tests/chrome/run.ts
 *
 * Two runs. In the first the extension is as people get it, and Chrome asks before it reads a site. In
 * the second it already has access to the made-up sites and to tab groups, so that nothing has to press
 * Chrome's own buttons.
 */
import { $ } from 'bun'
import { cp, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { launch, type Browser, type Page, type Target, type WebWorker } from 'puppeteer-core'
import { look } from './look'
import { NEIGHBOURS, OWN_HOSTS, publish, PORT, rise, serve } from './sites'

const root = join(import.meta.dir, '..', '..')
const work = join(root, 'chrome-test')
const pictures = join(work, 'pictures')
const storePictures = join(work, 'store')
const executablePath = process.env.CHROME_PATH ?? '/usr/bin/google-chrome'

await rm(work, { recursive: true, force: true })
await mkdir(pictures, { recursive: true })
await mkdir(storePictures, { recursive: true })
await $`openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=synora.test -keyout ${work}/key.pem -out ${work}/cert.pem`.quiet()
serve({ key: await Bun.file(join(work, 'key.pem')).text(), cert: await Bun.file(join(work, 'cert.pem')).text() })

const results: { name: string; ok: boolean; note?: string }[] = []
const problems: string[] = []

/** One thing to check. A failure is written down and the rest goes on, so one run shows all of them. */
async function check(name: string, work: () => Promise<string | void>) {
  try {
    const note = (await work()) || undefined
    results.push({ name, ok: true, note })
    console.log(`PASS  ${name}${note ? `  (${note})` : ''}`)
  } catch (error) {
    const note = error instanceof Error ? error.message : String(error)
    results.push({ name, ok: false, note })
    console.log(`FAIL  ${name}\n      ${note}`)
  }
}

function expect(value: unknown, what: string): asserts value {
  if (!value) throw new Error(what)
}

async function until<T>(look: () => Promise<T> | T, what: string, timeout = 10_000): Promise<NonNullable<T>> {
  const end = Date.now() + timeout
  let last: unknown
  while (Date.now() < end) {
    try {
      const found = await look()
      if (found) return found as NonNullable<T>
    } catch (error) {
      last = error
    }
    await Bun.sleep(100)
  }
  throw new Error(`Waited in vain for ${what}${last ? `: ${last instanceof Error ? last.message : last}` : ''}`)
}

/** The whole screen, with Chrome's own parts: the tab strip, the side panel, what it asks. */
const screen = (name: string) => $`import -window root ${join(pictures, `${name}.png`)}`.quiet().nothrow()

const looks: { name: string; faults: string[] }[] = []

/** A picture of a page, and what can be told of how it looks without eyes. */
const shot = async (page: Page, name: string, fullPage = false) => {
  await page.screenshot({ path: join(pictures, `${name}.png`) as `${string}.png`, fullPage })
  const { faults, facts } = await page.evaluate(look)
  looks.push({ name, faults })
  console.log(`      ${name}: ${facts}`)
}

interface Run {
  browser: Browser
  worker: WebWorker
  home: Page
  id: string
}

async function start(path: string, profile: string): Promise<Run> {
  const browser = await launch({
    executablePath,
    headless: false,
    pipe: true,
    enableExtensions: [path],
    userDataDir: join(work, profile),
    defaultViewport: null,
    ignoreDefaultArgs: ['--enable-automation'],
    args: [
      // GitHub's machines don't allow Chrome's own sandbox. Only this test's pages are opened.
      '--no-sandbox',
      '--no-first-run',
      '--lang=en-US',
      // The embeds of X and Instagram are made up here too, so that the pictures hold nobody's posts.
      `--host-resolver-rules=MAP *.synora.test 127.0.0.1:${PORT}, MAP syndication.twitter.com 127.0.0.1:${PORT}, MAP www.instagram.com 127.0.0.1:${PORT}, MAP stayingahead.ai 127.0.0.1:${PORT}, ${OWN_HOSTS.map((host) => `MAP ${host} 127.0.0.1:${PORT}`).join(', ')}`,
      '--ignore-certificate-errors',
    ],
  })
  const isWorker = (target: Target) => target.type() === 'service_worker' && target.url().endsWith('/worker.js')
  const target = await browser.waitForTarget(isWorker, { timeout: 20_000 })
  const worker = (await target.worker())!
  const id = new URL(target.url()).host
  worker.on('console', (message) => {
    if (['error', 'warn'].includes(message.type())) problems.push(`worker: ${message.text()}`)
  })
  const homeTarget = await browser.waitForTarget((item) => item.url() === `chrome-extension://${id}/home.html`, { timeout: 20_000 })
  const home = (await homeTarget.page())!
  home.on('pageerror', (error) => problems.push(`home: ${error}`))
  home.on('console', (message) => {
    if (['error', 'warn'].includes(message.type())) problems.push(`home: ${message.text()}`)
  })
  await home.waitForSelector('#command')
  // Not with Chrome's own switch for it, which would give every window this size, tiled ones too.
  await worker.evaluate(async () => {
    const window = await chrome.windows.getLastFocused()
    await chrome.windows.update(window.id!, { state: 'normal' })
    await chrome.windows.update(window.id!, { left: 0, top: 0, width: 1400, height: 940 })
  })
  await Bun.sleep(500)
  return { browser, worker, home, id }
}

const text = (page: Page) => page.evaluate(() => document.body.innerText)
const says = (page: Page, words: string, timeout?: number) => until(async () => (await text(page)).includes(words), `the words “${words}”`, timeout)

/** Clicks the button or link with this name, as a person would: with the mouse, where it is. */
async function click(page: Page, name: string) {
  const handle = await until(
    () =>
      page.evaluateHandle((wanted) => {
        const nameOf = (el: Element) => {
          const copy = el.cloneNode(true) as HTMLElement
          copy.querySelectorAll('[aria-hidden]').forEach((hidden) => hidden.remove())
          return (el.getAttribute('aria-label') ?? copy.textContent ?? '').trim()
        }
        // What is behind an open dialog can't be clicked.
        return [...(document.querySelector('dialog[open]') ?? document).querySelectorAll('button, a, label')].find((el) => nameOf(el).startsWith(wanted) && (el as HTMLElement).offsetParent) ?? null
      }, name).then((found) => found.asElement()),
    `a button named “${name}”`,
  )
  await (handle as any).click()
}

async function command(page: Page, words: string) {
  await page.bringToFront()
  await page.click('#command')
  await page.keyboard.type(words)
  await page.waitForSelector('[role=option]')
}

const tabs = (worker: WebWorker) => worker.evaluate(() => chrome.tabs.query({}))
const colours = (page: Page, value: 'light' | 'dark') => page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value }])

console.log(`Chrome: ${(await $`${executablePath} --version`.text()).trim()}\n`)

// ---------------------------------------------------------------- As people get it

const dist = join(root, 'dist')
{
  let run: Run | undefined
  await check('Chrome loads the extension, and it opens its home tab', async () => {
    run = await start(dist, 'profile-1')
    const [tab] = (await tabs(run.worker)).filter(({ pinned }) => pinned)
    expect(tab, 'The home tab is not pinned.')
  })
  if (run) {
    const { browser, worker, home, id } = run
    await check('Chrome finds nothing wrong with the package', async () => {
      const page = await browser.newPage()
      await page.goto('chrome://extensions')
      const info = await page.evaluate(
        (wanted) => (globalThis as any).chrome.developerPrivate.getExtensionsInfo({ includeDisabled: true }).then((all: any[]) => all.find((item) => item.id === wanted)),
        id,
      )
      await page.close()
      const errors = [...info.manifestErrors, ...info.runtimeErrors, ...info.installWarnings ?? []].map((item: any) => item.message ?? String(item))
      expect(!errors.length, errors.join('; '))
      const granted = (info.permissions?.simplePermissions ?? []).map((item: any) => item.message)
      return `asks at install: ${granted.length ? granted.join(', ') : 'nothing that Chrome warns about'}`
    })
    await check('the first screen', async () => {
      await says(home, 'See everyone in one place')
      await shot(home, '00-first-overview', true)
      await click(home, 'Feed')
      await says(home, 'Fill your feed')
      await shot(home, '01-first-run', true)
    })
    await check('Chrome asks before a site is read, and its Allow lets the feed in', async () => {
      await command(home, 'https://news.synora.test/feed.xml')
      await shot(home, '02-paste-a-link')
      await home.keyboard.press('Enter')
      await Bun.sleep(1500)
      await screen('03-chrome-asks')
      const allowed = () => worker.evaluate(() => chrome.permissions.contains({ origins: ['https://news.synora.test/*'] }))
      expect(!(await allowed()), 'Chrome did not ask.')
      let answered = ''
      // The question is Chrome's own window, so it is answered from the keyboard.
      for (const keys of [['Tab', 'Return'], ['Tab', 'Tab', 'Return'], ['shift+Tab', 'Return'], ['Return']]) {
        await $`xdotool key --delay 150 ${keys}`.quiet().nothrow()
        await Bun.sleep(700)
        if (await allowed()) {
          answered = keys.join(', ')
          break
        }
        if (!(await text(home)).includes("Synora can't show posts")) continue
        // That was Deny. It says so, and asks again.
        await click(home, 'Ask again')
        await Bun.sleep(1200)
      }
      expect(await allowed(), 'The question could not be answered from the keyboard.')
      await says(home, 'Following')
      await says(home, 'City opens its first floating library')
      return `answered with ${answered}`
    })
    await browser.close()
  }
}

// ---------------------------------------------------------------- With access given

const open = join(work, 'extension')
await cp(dist, open, { recursive: true })
const manifest = await Bun.file(join(open, 'manifest.json')).json()
manifest.permissions.push('tabGroups')
manifest.optional_permissions = manifest.optional_permissions.filter((item: string) => item !== 'tabGroups')
manifest.host_permissions = ['https://*.synora.test/*', ...OWN_HOSTS.map((host) => `https://${host}/*`), 'https://www.github.com/*', 'https://www.t.me/*']
await Bun.write(join(open, 'manifest.json'), JSON.stringify(manifest))

let run: Run | undefined
await check('it starts again with access given', async () => {
  run = await start(open, 'profile-2')
})
if (run) {
  const { browser, worker, home } = run

  await check('feeds are followed from a feed address and from a page', async () => {
    await click(home, 'Feed')
    for (const link of ['https://news.synora.test/feed.xml', 'letters.synora.test', 'https://garden.synora.test/']) {
      await command(home, link)
      await home.keyboard.press('Enter')
      await says(home, 'in your feed.')
      await click(home, 'Dismiss')
    }
    await says(home, 'What to plant when the ground is cold')
  })

  await check('the digest puts the story two sources have first', async () => {
    await says(home, 'since yesterday')
    const rows = await home.$$eval('.digest li', (all) => all.map((el) => (el as HTMLElement).innerText.replace(/\s+/g, ' ')))
    expect(/library/.test(rows[0]) && /also from/.test(rows[0]), `The first row is: ${rows[0]}`)
    return `${rows.length} rows, first: ${rows[0]}`
  })

  await check('pictures of the home tab, light, dark and narrow', async () => {
    await home.evaluate(() => scrollTo(0, 0))
    await colours(home, 'light')
    await shot(home, '04-home-light', true)
    await colours(home, 'dark')
    await shot(home, '05-home-dark', true)
    await colours(home, 'light')
    const pictures = await home.$$eval('.thumb img', (all) => all.map((el) => (el as HTMLImageElement).naturalWidth))
    expect(pictures.length && pictures.every(Boolean), `The pictures in the feed did not load: ${pictures}`)
    const wide = await home.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(wide <= 0, `The page is ${wide} pixels too wide.`)
  })

  await check('the overview shows accounts of X and Instagram next to the feed', async () => {
    await click(home, 'Overview')
    await click(home, 'AI companies')
    await command(home, 'https://x.com/nasa')
    await says(home, 'on the overview')
    await shot(home, '06-social-link')
    await home.keyboard.press('Enter')
    await says(home, '@nasa on X is on the overview.')
    await click(home, 'Dismiss')
    const seen = async () => {
      const texts = await Promise.all(home.frames().slice(1).map((frame) => frame.evaluate(() => document.body.innerText).catch(() => '')))
      return { x: texts.filter((words) => words.includes('Made-up post')).length, instagram: texts.filter((words) => words.includes('Made-up profile')).length }
    }
    await Bun.sleep(1500)
    // Only what is in sight is asked for: X turns away a browser that asks for many at once.
    const first = (await seen()).x
    expect(first > 0 && first < 14, `${first} of 19 cards loaded before the page was scrolled.`)
    const scrollThrough = async () => {
      const height = await home.evaluate(() => document.documentElement.scrollHeight)
      for (let top = 0; top < height; top += 300) {
        await home.evaluate((to) => scrollTo(0, to), top)
        await Bun.sleep(500)
      }
    }
    await scrollThrough()
    await until(async () => (await seen()).x === 19, `the frames of X; there are ${JSON.stringify(await seen())}`)
    await home.evaluate(() => scrollTo(0, 0))
    await shot(home, '20-overview-light', true)
    await screen('21-overview-window')
    await colours(home, 'dark')
    await shot(home, '22-overview-dark', true)
    await colours(home, 'light')
    await click(home, 'OpenAI on LinkedIn')
    await click(home, 'NVIDIA on Instagram')
    await until(async () => (await seen()).instagram === 1, 'the Instagram account of a card')
    await shot(home, '23-overview-other-accounts')
    await click(home, 'Instagram')
    await until(async () => (await seen()).instagram > 2, 'the Instagram accounts')
    await shot(home, '24-overview-instagram')
    await click(home, 'LinkedIn')
    await shot(home, '26-overview-linkedin', true)
    await click(home, 'All sites')
    await click(home, 'Add accounts')
    await says(home, 'Topics for your feed')
    await shot(home, '27-discover', true)
    await click(home, 'Everyone on AI')
    await click(home, 'Overview')
    await until(async () => (await home.$$('.card')).length === 83, 'a card for every name')
    await click(home, 'AI news')
    await until(async () => (await Promise.all(home.frames().slice(1).map((frame) => frame.evaluate(() => document.body.innerText).catch(() => '')))).some((words) => words.includes('Made-up website')), 'the page of Staying Ahead')
    await shot(home, '29-overview-news')
    await click(home, 'Everyone')
    for (const accent of ['ocean', 'violet', 'sunset']) {
      await worker.evaluate(async (value) => {
        const { settings } = await chrome.storage.local.get(['settings'])
        await chrome.storage.local.set({ settings: { ...(settings as object), accent: value } })
      }, accent)
      await home.waitForFunction((value) => document.documentElement.dataset.accent === value, {}, accent)
      await click(home, 'Discover')
      await shot(home, `30-${accent}-light`)
      await colours(home, 'dark')
      await shot(home, `30-${accent}-dark`)
      for (const view of ['Overview', 'Sites']) {
        await click(home, view)
        await home.evaluate(() => scrollTo(0, 0))
        await shot(home, `40-${accent}-${view.toLowerCase()}-dark`)
        await colours(home, 'light')
        await shot(home, `40-${accent}-${view.toLowerCase()}-light`)
        await colours(home, 'dark')
      }
      await colours(home, 'light')
      await click(home, 'Overview')
    }
    await worker.evaluate(async () => {
      const { settings } = await chrome.storage.local.get(['settings'])
      await chrome.storage.local.set({ settings: { ...(settings as object), accent: 'mint' } })
    })
    await click(home, 'Researchers and builders')
    await shot(home, '28-overview-researchers')
    await click(home, 'Everyone')
    await click(home, 'Feed')
    return `${first} of 19 loaded at first, all of them after scrolling`
  })

  await check('words, Hacker News, GitHub and Telegram are followed, and show what is theirs', async () => {
    await click(home, 'Discover')
    await says(home, 'Synora sends the words to Google News and Bluesky')
    await home.type('.words input', 'harbour')
    await shot(home, '31-discover-words')
    await home.keyboard.press('Enter')
    await says(home, 'Following “harbour”. Its latest 3 posts are in your feed.')
    await click(home, 'Hacker NewsThe front page')
    await says(home, 'Following Hacker News.')
    await click(home, 'GitHub trendingThe repo')
    await says(home, 'Following GitHub trending.')
    await click(home, 'Feed')
    for (const link of ['github.com/demo/tram-bell', 't.me/harbour_demo']) {
      await command(home, link)
      await home.keyboard.press('Enter')
      await says(home, 'in your feed.')
      await click(home, 'Dismiss')
    }
    const wanted = ['The Made-up Times · News', 'Crane Café · Bluesky', '1,240 likes', '312 points', '2 comments', 'made_up_reader The trick is', '770 stars today', 'tram-bell v2.0', 'The first one leaves at 00:20', '2.1K views']
    for (const words of wanted) await says(home, words)
    const marks = await home.$$eval('.source-list .mark.app img, .post .mark.app img', (all) => [...new Set(all.map((el) => el.getAttribute('src')))].sort())
    expect(marks.join() === '/logos/bluesky.svg,/logos/github.svg,/logos/telegram.png', `The logos in the feed: ${marks}`)
    await home.evaluate(() => scrollTo(0, 0))
    await shot(home, '32-feed-new-sources', true)
    await colours(home, 'dark')
    await shot(home, '33-feed-new-sources-dark', true)
    await colours(home, 'light')
    await command(home, 'slow trams')
    await shot(home, '34-follow-from-the-box')
    await home.keyboard.press('Escape')
    await click(home, '“harbour”')
    await home.waitForSelector('.source-details')
    await shot(home, '35-followed-words')
    // The pictures below are of what was there before.
    const { sources } = (await worker.evaluate(() => chrome.storage.local.get(['sources']))) as { sources: { key: string }[] }
    const mine = sources.map(({ key }) => key).filter((key) => /^(?:words|hackernews|github|telegram):/.test(key))
    expect(mine.length === 5, `These were followed: ${mine.join(', ')}`)
    for (const key of mine) await home.evaluate((gone) => (globalThis as any).chrome.runtime.sendMessage({ name: 'unfollow', args: { key: gone } }), key)
    await click(home, 'Feed')
    await until(async () => !(await text(home)).includes('tram-bell'), 'their posts to go')
    return mine.join(', ')
  })

  await check('a number of points leaves posts out until they get there, and a topic keeps to its number of stories', async () => {
    const titles = () => home.$$eval('.post strong', (all) => all.map((el) => el.textContent))
    const rows = () => home.$$eval('.digest li', (all) => all.length)
    await click(home, 'Discover')
    await click(home, 'Hacker NewsThe front page')
    await says(home, 'Following Hacker News.')
    await until(
      () =>
        home.evaluate(() => {
          const button = [...document.querySelectorAll<HTMLElement>('.source-list button')].find((el) => el.textContent!.includes('Hacker News'))
          button?.click()
          return Boolean(button)
        }),
      'Hacker News among the sources',
    )
    await until(async () => (await titles()).length === 2, 'both stories')
    await home.click('.min-score input')
    await home.keyboard.type('100')
    await home.keyboard.press('Enter')
    await until(async () => (await titles()).length === 1, 'the story with 41 points to go')
    await says(home, '1 post with fewer than 100 points is left out.')
    await shot(home, '36-at-least-100-points')
    await colours(home, 'dark')
    await shot(home, '37-at-least-100-points-dark')
    await colours(home, 'light')

    rise()
    await worker.evaluate(async () => {
      const { status } = (await chrome.storage.local.get('status')) as any
      status['hackernews:top'].lastCheckedAt = 1
      await chrome.storage.local.set({ status })
      await chrome.alarms.create('check-feeds', { when: Date.now() + 500 })
    })
    await until(async () => (await titles()).length === 2, 'the story that got to 140 points', 60_000)
    const badge = await until(() => worker.evaluate(() => chrome.action.getBadgeText({})), 'the number on the icon')
    expect(badge === '1', `The badge says ${badge}.`)
    expect(await home.$('.post[data-unread]'), 'It does not show as new.')

    await click(home, 'Feed')
    const before = await until(rows, 'the digest')
    await click(home, 'Settings')
    await home.waitForSelector('.topic-limits select')
    await home.evaluate(() => document.querySelector('.topic-limits')!.closest('section')!.previousElementSibling!.scrollIntoView())
    await shot(home, '38-settings-less-noise')
    await colours(home, 'dark')
    await shot(home, '39-settings-less-noise-dark')
    await colours(home, 'light')
    const select = (await home.evaluateHandle(() => [...document.querySelectorAll('.topic-limits label')].find((el) => el.textContent!.startsWith('Developers'))!.querySelector('select'))).asElement() as any
    await select.select('0')
    await click(home, 'Close')
    await until(async () => (await rows()) === before - 2, `the stories of that topic to go; there are ${await rows()} of ${before}`)
    const after = await rows()
    await worker.evaluate(async () => {
      const { settings } = (await chrome.storage.local.get('settings')) as any
      await chrome.storage.local.set({ settings: { ...settings, digestLimits: {} } })
    })
    await until(async () => (await rows()) === before, 'them to come back')
    await home.evaluate(() => (globalThis as any).chrome.runtime.sendMessage({ name: 'unfollow', args: { key: 'hackernews:top' } }))
    await until(async () => (await rows()) === before - 2, 'Hacker News to go')
    return `the badge said ${badge}; the digest went from ${before} to ${after}`
  })

  await check('the keyboard goes through the feed', async () => {
    await home.evaluate(() => (document.activeElement as HTMLElement)?.blur())
    await home.keyboard.press('j')
    await home.keyboard.press('j')
    const at = await home.evaluate(() => [...document.querySelectorAll('.post-link')].indexOf(document.activeElement!))
    expect(at === 1, `J twice went to post ${at}.`)
  })

  const canSplit = await worker.evaluate(() => typeof chrome.tabs.createSplit === 'function')
  console.log(`      Split View for extensions: ${canSplit ? 'yes' : 'no'}`)

  await check('a post opens beside the feed, and the next one takes its place', async () => {
    await home.evaluate(() => scrollTo(0, 0))
    await home.evaluate(() => document.querySelectorAll<HTMLElement>('.post-link')[1].scrollIntoView({ block: 'center' }))
    await (await home.$$('.post-link'))[0].click()
    const reading = await until(async () => (await tabs(worker)).find(({ id: tabId, pinned, index }) => tabId && index > 0 && pinned === canSplit), 'the tab of the post')
    const first = (await tabs(worker)).find(({ index }) => index === 0)!
    if (canSplit) expect(first.splitViewId !== -1 && first.splitViewId === reading.splitViewId, `They are not side by side: ${first.splitViewId}, ${reading.splitViewId}`)
    await Bun.sleep(1500)
    await screen('07-post-beside-feed')
    const before = (await tabs(worker)).length
    await home.bringToFront()
    await (await home.$$('.post-link'))[1].click()
    await Bun.sleep(1500)
    expect((await tabs(worker)).length === before, 'The next post opened another tab.')
    return canSplit ? 'in Split View' : 'in one reading tab'
  })

  await check('a workspace is made', async () => {
    await home.bringToFront()
    await home.evaluate(() => scrollTo(0, 0))
    await click(home, 'Sites')
    await colours(home, 'dark')
    await shot(home, '24-sites-dark', true)
    await colours(home, 'light')
    await shot(home, '24-sites', true)
    const logos = await home.$$eval('.sites .mark.app img', (all) => all.map((el) => (el as HTMLImageElement).naturalWidth > 0 && el.getAttribute('src')))
    expect(logos.length === 1 && logos[0] === '/logos/x.svg', `The logos on the sites: ${logos}`)
    await click(home, 'New')
    await home.waitForSelector('dialog[open] input[type=text]')
    await home.keyboard.press('Tab')
    await home.type('dialog .field input', 'Test desk')
    for (const name of ['one', 'two', 'three', 'four']) {
      await home.type('dialog .row input', `${name}.synora.test`)
      await click(home, 'Add')
    }
    await shot(home, '08-workspace-editor-light')
    await colours(home, 'dark')
    await shot(home, '09-workspace-editor-dark')
    await colours(home, 'light')
    await click(home, 'Save workspace')
    await says(home, 'Test desk')
  })

  const mine = async () => (await tabs(worker)).filter(({ url }) => /\/\/(one|two|three|four)\./.test(url ?? ''))
  await check('it opens side by side in a named group, and a second click opens nothing new', async () => {
    await click(home, 'Test desk')
    await until(async () => (await mine()).length === 4, 'four tabs')
    await Bun.sleep(2500)
    const open = await mine()
    await screen('10-workspace-open')
    if (canSplit) {
      const [a, b, c, d] = open.map(({ splitViewId }) => splitViewId)
      expect(a !== -1 && a === b && c !== -1 && c === d && a !== c, `The pairs are: ${[a, b, c, d]}`)
      const groups = await worker.evaluate(() => chrome.tabGroups.query({}))
      expect(groups.length === 1 && groups[0].title === 'Test desk', `The groups are: ${JSON.stringify(groups)}`)
      expect(open.every(({ groupId }) => groupId === groups[0].id), 'Not all of its tabs are in the group.')
    }
    await home.bringToFront()
    await click(home, 'Test desk')
    await Bun.sleep(1500)
    expect((await mine()).length === 4, 'The second click opened more tabs.')
    expect((await mine()).some(({ active }) => active), 'The second click did not go to it.')
    return canSplit ? 'two Split View pairs' : 'tiled windows, as this Chrome has no Split View for extensions'
  })

  await check('a site that was closed comes back into its place', async () => {
    const two = (await mine()).find(({ url }) => url!.includes('two'))!
    await worker.evaluate((id) => chrome.tabs.remove(id), two.id!)
    await home.bringToFront()
    await click(home, 'Test desk')
    await until(async () => (await mine()).length === 4, 'the fourth tab')
    await Bun.sleep(1500)
    if (!canSplit) return
    const open = await mine()
    const id = (name: string) => open.find(({ url }) => url!.includes(name))!.splitViewId
    expect(id('one') !== -1 && id('one') === id('two'), `Their pairs are: ${id('one')}, ${id('two')}`)
  })

  await check('its tabs are closed together', async () => {
    await home.bringToFront()
    await click(home, 'Close the tabs of Test desk')
    await until(async () => !(await mine()).length, 'its tabs to go')
  })

  await check('tiled windows fill the screen', async () => {
    await click(home, 'Edit Test desk')
    await home.waitForSelector('dialog[open]')
    await click(home, 'Tiled windows')
    await click(home, 'Save workspace')
    await click(home, 'Test desk')
    await until(async () => (await mine()).length === 4, 'four windows')
    await Bun.sleep(2500)
    await screen('11-tiled-windows')
    const windows = await worker.evaluate(() => chrome.windows.getAll({ windowTypes: ['popup'] }))
    const told = windows.map(({ left, top, width, height }) => `${width}x${height}+${left}+${top}`).join(' ')
    expect(windows.length === 4, `There are ${windows.length} windows.`)
    const covered = windows.some((a, index) =>
      windows.slice(index + 1).some((b) => Math.min(a.left! + a.width!, b.left! + b.width!) - Math.max(a.left!, b.left!) > 40 && Math.min(a.top! + a.height!, b.top! + b.height!) - Math.max(a.top!, b.top!) > 40),
    )
    expect(!covered, `They cover each other: ${told}`)
    const size = await home.evaluate(() => window.screen.availWidth * window.screen.availHeight)
    const share = windows.reduce((sum, { width, height }) => sum + width! * height!, 0) / size
    expect(share > 0.9, `They fill ${Math.round(share * 100)}% of the screen: ${told}`)
    await home.bringToFront()
    await click(home, 'Close the tabs of Test desk')
    return told
  })

  await check('a check in the background finds a new post and counts it', async () => {
    await home.bringToFront()
    await click(home, 'Feed')
    publish()
    await worker.evaluate(async () => {
      const { status } = (await chrome.storage.local.get('status')) as any
      for (const item of Object.values<any>(status)) item.lastCheckedAt = 1
      await chrome.storage.local.set({ status })
      await chrome.alarms.create('check-feeds', { when: Date.now() + 500 })
    })
    const badge = await until(() => worker.evaluate(() => chrome.action.getBadgeText({})), 'the number on the icon', 60_000)
    expect(badge === '1', `The badge says ${badge}.`)
    await says(home, 'Snowdrops are up early this year')
  })

  await check('its keys go to the home tab', async () => {
    const commands = await worker.evaluate(() => chrome.commands.getAll())
    const keys = commands.map(({ name, shortcut }) => `${name}: ${shortcut || 'none'}`).join(', ')
    expect(commands.every(({ shortcut }) => shortcut), `Chrome gave out these keys: ${keys}`)
    const page = await browser.newPage()
    await page.goto('https://two.synora.test/')
    await page.bringToFront()
    await page.click('h1')
    await $`xdotool key --clearmodifiers alt+shift+s`.quiet().nothrow()
    await until(async () => (await tabs(worker)).find(({ index, active, pinned }) => !index && active && pinned), `the home tab (${keys})`, 4000)
    await page.close()
    return keys
  })

  await check('the side panel opens next to a page', async () => {
    const page = await browser.newPage()
    await page.goto('https://one.synora.test/')
    await page.bringToFront()
    await page.click('h1')
    await $`xdotool key --clearmodifiers alt+shift+y`.quiet().nothrow()
    const isPanel = (target: Target) => target.url().endsWith('/sidepanel.html')
    let how = 'with its keys'
    let target = await browser.waitForTarget(isPanel, { timeout: 5000 }).catch(() => undefined)
    if (!target) {
      how = 'with a click on its icon'
      const extension = [...(await browser.extensions()).values()].find((item) => item.name === 'Synora')!
      await extension.triggerAction(page)
      target = await browser.waitForTarget(isPanel, { timeout: 8000 })
    }
    const panel = await target.asPage()
    panel.on('pageerror', (error) => problems.push(`side panel: ${error}`))
    await panel.waitForSelector('.sites')
    await Bun.sleep(1000)
    await says(panel, 'Snowdrops are up early this year')
    await screen('12-side-panel')
    await shot(panel, '13-side-panel-light', true)
    await colours(panel, 'dark')
    await shot(panel, '14-side-panel-dark', true)
    await colours(panel, 'light')
    await click(panel, 'Add this page')
    await says(panel, 'needs to see the titles and addresses of your open tabs')
    await shot(panel, '18-side-panel-tabs-note', true)
    await click(panel, 'Not now')
    return how
  })

  await check('the settings', async () => {
    await home.bringToFront()
    await click(home, 'Settings')
    await home.waitForSelector('dialog[open]')
    await shot(home, '15-settings-light')
    await colours(home, 'dark')
    await shot(home, '16-settings-dark')
    await colours(home, 'light')
    await click(home, 'Close')
  })

  await check('beside a post, the home tab still fits', async () => {
    const page = await browser.newPage()
    await page.setViewport({ width: 690, height: 860 })
    await page.goto(home.url())
    await page.waitForSelector('.card')
    await shot(page, '25-overview-half-width', true)
    await click(page, 'Feed')
    await page.waitForSelector('.post')
    await shot(page, '17-home-half-width', true)
    await page.close()
  })

  await check('pictures for the store page, 1280 by 800, with made-up people only', async () => {
    const before = await worker.evaluate(() => chrome.storage.local.get(['accounts']))
    await worker.evaluate(
      (people) =>
        chrome.storage.local.set({
          accounts: people.flatMap(({ handle, name }) => [
            { site: 'x', handle, name, group: name, list: 'Neighbours' },
            { site: 'instagram', handle, name, group: name, list: 'Neighbours' },
          ]),
        }),
      NEIGHBOURS,
    )
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 })
    await colours(page, 'light')
    await page.goto(home.url())
    const take = async (name: string) => {
      await page.mouse.move(640, 799)
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await Bun.sleep(400)
      await shot(page, `store-${name}`)
      await $`cp ${join(pictures, `store-${name}.png`)} ${join(storePictures, `${name}.png`)}`
    }
    await page.waitForSelector('.card iframe')
    await click(page, 'The Winter Garden on Instagram')
    await Bun.sleep(1500)
    await take('1-overview')
    await click(page, 'Feed')
    await says(page, 'since yesterday')
    await take('2-feed')
    await click(page, 'Sites')
    await take('3-workspaces')
    await click(page, 'Discover')
    await take('4-discover')
    await click(page, 'Overview')
    await colours(page, 'dark')
    await take('5-overview-dark')
    await page.close()
    await worker.evaluate((all) => chrome.storage.local.set(all), before)
    const sizes = (await $`identify -format "%wx%h " ${storePictures}/1-overview.png ${storePictures}/2-feed.png ${storePictures}/3-workspaces.png ${storePictures}/4-discover.png ${storePictures}/5-overview-dark.png`.text()).trim()
    expect(sizes.split(' ').every((size) => size === '1280x800'), sizes)
    return sizes
  })

  await check('nothing is hard to read, cut off or covered', async () => {
    const faults = looks.flatMap((item) => item.faults.map((fault) => `${item.name}: ${fault}`))
    expect(!faults.length, faults.join('\n      '))
    return `${looks.length} pictures measured`
  })

  await check('nothing in the pages or the worker went wrong on the way', async () => {
    expect(!problems.length, [...new Set(problems)].join('\n      '))
  })
  await browser.close()
}

const failed = results.filter(({ ok }) => !ok)
console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`)
await Bun.write(join(work, 'results.json'), JSON.stringify(results, null, 2))
process.exit(failed.length ? 1 : 0)
