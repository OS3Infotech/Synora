/**
 * Asks each feed a topic starts with, as Synora would, and prints what it answers. A site can turn
 * GitHub's machines away, so it never fails a run. Started by hand, with "live" ticked.
 */
import { blogRssUrl, parseBlogFeed } from '../../../lib/watch/sites/blog'
import { classifyLink } from '../../src/shared/links'
import { isOwnSite } from '../../src/shared/types'
import { STARTER_PACKS } from '../../src/shared/sites'

const extra = (process.env.EXTRA_FEEDS ?? '').split(/\s+/).filter(Boolean).map((url) => ({ topic: 'extra', name: url, url }))
const links = [...STARTER_PACKS.flatMap(({ topic, links }) => links.map((link) => ({ topic, ...link }))), ...extra]

await Promise.all(
  links.map(async ({ topic, name, url }) => {
    const link = classifyLink(url)
    // sources.ts follows these.
    if (link?.kind === 'feed' && isOwnSite(link.target.site)) return
    const address = link?.kind === 'feed' ? blogRssUrl(link.target.site, link.target.handle) : url
    try {
      const res = await fetch(address, { headers: { accept: 'application/rss+xml, application/atom+xml, */*;q=0.5', 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/159 Safari/537.36' }, signal: AbortSignal.timeout(20_000) })
      const text = await res.text()
      const posts = parseBlogFeed(text, 'rss', address).posts
      const newest = Math.max(0, ...posts.map((post) => post.createdAtMs))
      const moved = new URL(res.url).origin === new URL(address).origin ? '' : ` MOVED ${res.url}`
      console.log(`FEED ${res.ok && posts.length ? 'ok ' : 'BAD'} ${res.status} ${posts.length} posts, newest ${newest ? new Date(newest).toISOString().slice(0, 10) : 'none'} ${link?.kind} | ${topic} | ${name} | ${address}${moved}`)
    } catch (error) {
      console.log(`FEED BAD ${error} | ${topic} | ${name} | ${address}`)
    }
  }),
)
