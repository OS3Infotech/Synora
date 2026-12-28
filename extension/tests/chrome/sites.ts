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

export function serve(tls: { key: string; cert: string }) {
  return Bun.serve({
    port: PORT,
    tls,
    fetch(request) {
      const host = (request.headers.get('host') ?? '').replace(/:\d+$/, '')
      const { pathname } = new URL(request.url)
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
