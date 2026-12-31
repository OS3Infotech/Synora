/** Made-up sites for the Chrome test, on this machine only. Chrome is told that *.synora.test is here. */
export const PORT = 8443

const minutes = (count: number) => new Date(Date.now() - count * 60_000).toUTCString()

interface Item {
  title: string
  path: string
  ago: number
  about: string
  picture?: string
}

const feeds: Record<string, { name: string; items: Item[] }> = {
  news: {
    name: 'Harbour News',
    items: [
      { title: 'City opens its first floating library', path: '/library', ago: 95, about: 'Readers can borrow books from a converted ferry from Monday, and return them at any stop on the line.', picture: '/library.svg' },
      { title: 'Tram line four to run through the night', path: '/tram', ago: 240, about: 'The first night trams leave in January, every twenty minutes until six.' },
      { title: 'Rain expected until Thursday', path: '/rain', ago: 400, about: 'Take an umbrella. The weekend looks dry.' },
      { title: 'Old harbour crane gets a second life', path: '/crane', ago: 60 * 24 * 4, about: 'It will hold a small café with a very good view.' },
    ],
  },
  letters: {
    name: 'Slow Letters',
    items: [
      { title: 'A floating library opens in the city, and why it matters', path: '/why-libraries', ago: 30, about: 'What a ferry full of books says about how a city sees its readers. A long read for a quiet evening.' },
      { title: 'Notes on keeping a notebook', path: '/notebook', ago: 60 * 24 * 9, about: 'Three habits that lasted.' },
    ],
  },
  garden: {
    name: 'The Winter Garden',
    items: [{ title: 'What to plant when the ground is cold', path: '/plant', ago: 700, about: 'Garlic, broad beans and patience.', picture: '/plant.svg' }],
  },
}

/** Published while the test runs, to be found by a check in the background. */
export const publish = () =>
  feeds.garden.items.unshift({ title: 'Snowdrops are up early this year', path: '/snowdrops', ago: 0, about: 'Look under the hedge.' })

const HUES: Record<string, number> = { news: 210, letters: 30, garden: 130, one: 260, two: 20, three: 170, four: 330 }

const feedOf = (name: string, host: string) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${feeds[name].name}</title><link>https://${host}/</link>
${feeds[name].items
  .map(({ title, path, ago, about, picture }) => `<item><title>${title}</title><link>https://${host}${path}</link><guid>${path}</guid><pubDate>${minutes(ago)}</pubDate><description><![CDATA[<p>${about}</p>${picture ? `<img src="https://${host}${picture}">` : ''}]]></description></item>`)
  .join('\n')}
</channel></rss>`

/** Made-up people for the pictures of the store page, which show nobody's real posts. */
export const NEIGHBOURS = [
  { handle: 'harbour_library_demo', name: 'Harbour Library', posts: ['The ferry is painted, the shelves are in, and the first readers come aboard on Monday.', 'Lost: one bookmark, blue, last seen in a cookbook.', 'We are open until eight tonight. The kettle is on.'] },
  { handle: 'winter_garden_demo', name: 'The Winter Garden', posts: ['Snowdrops are up early this year. Look under the hedge.', 'Garlic goes in today. Broad beans can wait for a dry morning.', 'Free seed swap on Saturday, by the greenhouse.'] },
  { handle: 'tram_four_demo', name: 'Tram Four', posts: ['Night trams start in January, every twenty minutes until six.', 'The old bell is back. You will hear it before you see us.', 'Thank you for 1 million rides this year.'] },
  { handle: 'crane_cafe_demo', name: 'Crane Café', posts: ['Soup today: leek and potato. The view is included.', 'We found a table for the top deck. Now to get it up there.', 'Closed on Thursday for the wind.'] },
  { handle: 'slow_letters_demo', name: 'Slow Letters', posts: ['New letter: what a ferry full of books says about a city.', 'Three habits that kept my notebook going.', 'A quiet evening, a long read, no notifications.'] },
]

/** Stands in for the pages X and Instagram make for showing a profile on other sites. */
const embedOf = (host: string, path: string) => {
  const x = host === 'syndication.twitter.com'
  const handle = decodeURIComponent(path.split('/').filter(Boolean)[x ? 3 : 0] ?? '').replace(/[^\w.]/g, '')
  const hue = [...handle].reduce((sum, char) => sum + char.charCodeAt(0) * 7, 0) % 360
  const box = (index: number, style: string) => `<div style="background:hsl(${hue + index * 25} 45% ${45 + (index % 3) * 12}%);${style}"></div>`
  const neighbour = NEIGHBOURS.find((item) => item.handle === handle)
  if (neighbour) {
    const head = `<div style="display:flex;gap:10px;align-items:center;padding:14px"><span style="width:38px;height:38px;border-radius:50%;background:hsl(${hue} 45% 45%)"></span><span><b>${neighbour.name}</b><br><span style="color:#566">@${handle}</span></span></div>`
    const list = x
      ? neighbour.posts.map((post, index) => `<article style="padding:12px 14px;border-top:1px solid #dde"><p style="margin:0 0 10px;line-height:1.4">${post}</p>${index === 0 ? box(index, 'height:130px;border-radius:12px') : ''}</article>`).join('')
      : `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:2px">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((index) => box(index, 'aspect-ratio:1')).join('')}</div>`
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${neighbour.name}</title></head><body style="margin:0;font:15px system-ui;background:#fff;color:#111">${head}${list}</body></html>`
  }
  const body = x
    ? [1, 2, 3, 4, 5].map((index) => `<article style="padding:14px;border-bottom:1px solid #dde"><b>@${handle}</b><p style="margin:4px 0 10px">Made-up post ${index}, as short as such posts are.</p>${index % 2 ? box(index, 'height:120px;border-radius:12px') : ''}</article>`).join('')
    : `<header style="padding:16px"><b>${handle}</b><br>Made-up profile</header><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:2px">${[1, 2, 3, 4, 5, 6].map((index) => box(index, 'aspect-ratio:1')).join('')}</div>`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${handle}</title></head><body style="margin:0;font:15px system-ui;background:#fff;color:#111">${body}</body></html>`
}

/** Stands in for the sites that the extension reads itself. */
export const OWN_HOSTS = ['news.google.com', 'api.bsky.app', 'hacker-news.firebaseio.com', 'github.com', 't.me']

const GOOGLE_NEWS = () =>
  `<rss version="2.0"><channel><title>Google News</title>${[
    ['Harbour cranes to be lit at night', 'The Made-up Times', 50],
    ['Why the harbour smells of cinnamon this week', 'Invented Post', 300],
  ]
    .map(([title, paper, ago]) => `<item><title>${title} - ${paper}</title><link>https://news.google.com/rss/articles/${ago}</link><guid>${ago}</guid><pubDate>${minutes(Number(ago))}</pubDate><source url="https://paper.synora.test">${paper}</source></item>`)
    .join('')}</channel></rss>`

const BLUESKY = () =>
  JSON.stringify({
    posts: [{ uri: 'at://did:plc:demo/app.bsky.feed.post/1', author: { did: 'did:plc:demo', handle: 'crane.synora.test', displayName: 'Crane Café' }, record: { text: 'Soup today: leek and potato. The harbour view is included.', createdAt: new Date(Date.now() - 20 * 60_000).toISOString() }, likeCount: 1240, indexedAt: new Date().toISOString() }],
  })

const now = () => Math.floor(Date.now() / 1000)
let askPoints = 41
/** The second story of Hacker News gets more points, to be found by a check in the background. */
export const rise = () => (askPoints = 140)
const HACKER_NEWS: Record<string, () => unknown> = {
  '/v0/topstories.json': () => [1, 2],
  '/v0/item/1.json': () => ({ id: 1, type: 'story', by: 'ana', title: 'A library that floats, and how its shelves stay up', url: 'https://one.synora.test/shelves', score: 312, descendants: 2, time: now() - 3000, kids: [11, 12] }),
  '/v0/item/2.json': () => ({ id: 2, type: 'story', by: 'ben', title: 'Ask HN: What do you read on trams?', text: 'I have forty minutes each way.<p>Short stories are too short.', score: askPoints, descendants: 1, time: now() - 9000, kids: [13] }),
  '/v0/item/11.json': () => ({ id: 11, type: 'comment', by: 'made_up_reader', text: 'The trick is a small lip on every shelf, as on a ship&#x27;s galley. We did the same on ours and lost two books in nine years.' }),
  '/v0/item/12.json': () => ({ id: 12, type: 'comment', by: 'invented', text: 'I went on Monday. Bring a jumper.' }),
  '/v0/item/13.json': () => ({ id: 13, type: 'comment', by: 'made_up_reader', text: 'Timetables.' }),
}

const TRENDING = `<main>${[
  ['demo/tram-bell', 'Rings when a tram is near', 'Python', '9,785', '770'],
  ['demo/leek-soup', 'A recipe book you can fork', 'TypeScript', '1,204', '96'],
]
  .map(([name, about, language, stars, today]) => `<article class="Box-row"><h2 class="h3"><a href="/${name}">${name}</a></h2><p>${about}</p><span itemprop="programmingLanguage">${language}</span><a href="/${name}/stargazers">${stars}</a><span>${today} stars today</span></article>`)
  .join('')}</main>`

const RELEASES = () =>
  `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Release notes from tram-bell</title><entry><id>r2</id><updated>${new Date(Date.now() - 80 * 60_000).toISOString()}</updated><link rel="alternate" type="text/html" href="https://github.com/demo/tram-bell/releases/tag/v2.0"/><title>v2.0</title><content type="html">&lt;p&gt;Quieter at night, and it no longer rings for buses.&lt;/p&gt;</content></entry></feed>`

const TELEGRAM = () =>
  `<html><head><meta property="og:title" content="Harbour Notices"></head><body>${[
    [1, 'The ferry is ten minutes late.', 500],
    [2, 'Night trams start on Friday.<br/>The first one leaves at <b>00:20</b>.', 40],
  ]
    .map(([id, text, ago]) => `<div class="tgme_widget_message js-widget_message" data-post="harbour_demo/${id}"><div class="tgme_widget_message_text js-message_text" dir="auto">${text}</div><span class="tgme_widget_message_views">2.1K</span><time datetime="${new Date(Date.now() - Number(ago) * 60_000).toISOString()}"></time></div>`)
    .join('')}</body></html>`

function ownSite(host: string, path: string): Response | undefined {
  const answer = (body: string, type: string) => new Response(body, { headers: { 'content-type': `${type}; charset=utf-8` } })
  if (host === 'news.google.com') return answer(GOOGLE_NEWS(), 'application/xml')
  if (host === 'api.bsky.app') return answer(BLUESKY(), 'application/json')
  if (host === 'hacker-news.firebaseio.com') return HACKER_NEWS[path] ? answer(JSON.stringify(HACKER_NEWS[path]()), 'application/json') : new Response('null')
  if (host === 'github.com') return path === '/trending' ? answer(TRENDING, 'text/html') : path === '/demo/tram-bell/releases.atom' ? answer(RELEASES(), 'application/atom+xml') : new Response('', { status: 404 })
  if (host === 't.me') return answer(path === '/s/harbour_demo' ? TELEGRAM() : '<div class="tgme_page">Send message</div>', 'text/html')
}

export function serve(tls: { key: string; cert: string }) {
  return Bun.serve({
    port: PORT,
    tls,
    fetch(request) {
      const host = (request.headers.get('host') ?? '').replace(/:\d+$/, '')
      const { pathname } = new URL(request.url)
      if (host === 'stayingahead.ai') return new Response('<!doctype html><title>News</title><body style="margin:16px;font:15px system-ui;background:#fff;color:#111"><h1>Made-up website</h1><p>Its news of the day.</p>', { headers: { 'content-type': 'text/html; charset=utf-8' } })
      if (host === 'syndication.twitter.com' || host === 'www.instagram.com') return new Response(embedOf(host, pathname), { headers: { 'content-type': 'text/html; charset=utf-8' } })
      const own = ownSite(host, pathname)
      if (own) return own
      const name = host.split('.')[0]
      const hue = HUES[name] ?? 0
      const type = (kind: string) => ({ headers: { 'content-type': kind } })
      if (pathname.endsWith('.svg')) {
        return new Response(
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200"><rect width="300" height="200" fill="hsl(${hue} 45% 55%)"/><circle cx="220" cy="60" r="28" fill="hsl(${hue + 40} 70% 80%)"/><path d="M0 150q75-40 150 0t150 0v50H0z" fill="hsl(${hue} 45% 35%)"/></svg>`,
          type('image/svg+xml'),
        )
      }
      if (feeds[name] && pathname === '/feed.xml') return new Response(feedOf(name, host), type('application/rss+xml'))
      const title = feeds[name]?.items.find(({ path }) => path === pathname)?.title ?? feeds[name]?.name ?? `Site ${name}`
      const link = feeds[name] ? '<link rel="alternate" type="application/rss+xml" href="/feed.xml">' : ''
      return new Response(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>${link}</head><body style="margin:0;font:18px system-ui;background:hsl(${hue} 50% 92%);color:#222"><h1 style="margin:0;padding:40px;background:hsl(${hue} 50% 40%);color:#fff">${title}</h1><p style="padding:0 40px">${host}</p></body></html>`,
        type('text/html; charset=utf-8'),
      )
    },
  })
}
