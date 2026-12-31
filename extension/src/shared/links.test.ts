import { describe, expect, test } from 'bun:test'
import { accountEmbed, accountKey, accountOf, accountPage, addAccounts, peopleOf } from './accounts'
import { addPack, AI_ACCOUNTS, AI_PACKS, packAccounts } from './ai-list'
import { classifyLink, followWords, makeSource, parseLink, safeUrl, sourceName, sourcePage, withTwins } from './links'
import { DEFAULT_SITES, MORE_SITES, STARTER_PACKS, STARTER_WORKSPACES } from './sites'

const feed = (input: string) => {
  const link = classifyLink(input)
  return link?.kind === 'feed' ? { site: link.target.site, handle: link.target.handle, origins: link.origins } : link?.kind
}

describe('what a pasted link is', () => {
  test('open sites are followed, and Chrome is asked for as little as there can be', () => {
    expect(feed('https://bsky.app/profile/bsky.app')).toEqual({ site: 'bluesky', handle: 'bsky.app', origins: ['https://public.api.bsky.app/*'] })
    expect(feed('https://mastodon.social/@Gargron')).toEqual({ site: 'mastodon', handle: 'Gargron@mastodon.social', origins: ['https://mastodon.social/*', 'https://www.mastodon.social/*'] })
    expect(feed('@Gargron@mastodon.social')).toEqual({ site: 'mastodon', handle: 'Gargron@mastodon.social', origins: ['https://mastodon.social/*', 'https://www.mastodon.social/*'] })
    expect(feed('medium.com/@ev')).toEqual({ site: 'medium', handle: '@ev', origins: ['https://medium.com/*', 'https://www.medium.com/*'] })
    expect(feed('https://importai.substack.com/p/some-post')).toEqual({ site: 'substack', handle: 'importai', origins: ['https://importai.substack.com/*'] })
    expect(feed('https://matt.wordpress.com')).toEqual({ site: 'wordpress', handle: 'matt', origins: ['https://matt.wordpress.com/*'] })
    expect(feed('http://example.com/feed.xml')).toEqual({ site: 'rss', handle: 'https://example.com/feed.xml', origins: ['https://example.com/*', 'https://www.example.com/*'] })
  })

  test('the big social sites open as tabs, with a name that says whose page it is', () => {
    const tab = (input: string) => {
      const link = classifyLink(input)
      return link?.kind === 'tab' ? link.title : link?.kind
    }
    expect(tab('https://x.com/nasa')).toBe('@nasa · X')
    expect(tab('https://twitter.com/nasa')).toBe('@nasa · X')
    expect(tab('https://www.instagram.com/nasa/')).toBe('@nasa · Instagram')
    expect(tab('https://www.linkedin.com/in/some-one/')).toBe('some-one · LinkedIn')
    expect(tab('https://www.linkedin.com/company/os3infotech/')).toBe('os3infotech · LinkedIn')
    expect(tab('https://www.youtube.com/@NASA/videos')).toBe('@NASA · YouTube')
    expect(tab('https://www.reddit.com/r/LocalLLaMA/')).toBe('r/LocalLLaMA · Reddit')
    // Their feeds too: these sites are not read, whatever address is pasted.
    expect(tab('https://www.reddit.com/r/LocalLLaMA/.rss')).toBe('r/LocalLLaMA · Reddit')
    expect(tab('https://www.youtube.com/feeds/videos.xml?channel_id=UC1')).toBe('YouTube')
    expect(tab('https://www.tiktok.com/@nasa')).toBe('@nasa · TikTok')
  })

  test('hosts that only look like a known one are not taken for it', () => {
    expect(classifyLink('https://fedex.com/')?.kind).toBe('lookup')
    expect(classifyLink('https://notlinkedin.com/')?.kind).toBe('lookup')
    expect(classifyLink('https://x.com.example.org/nasa')?.kind).toBe('lookup')
  })

  test('any other site is looked at for a feed', () => {
    expect(classifyLink('simonwillison.net')).toEqual({ kind: 'lookup', host: 'simonwillison.net', url: 'https://simonwillison.net/', origins: ['https://simonwillison.net/*', 'https://www.simonwillison.net/*'] })
  })

  test('words are not links', () => {
    for (const words of ['', 'open ai', 'openai', 'v1.5', 'javascript:alert(1)', 'file:///etc/passwd', 'chrome://settings', 'https://user:pw@example.com']) {
      expect(parseLink(words)).toBeUndefined()
    }
  })
})

test('an address is asked for with and without www, as a site can send one on to the other', () => {
  expect(withTwins(['https://www.latent.space/*'])).toEqual(['https://www.latent.space/*', 'https://latent.space/*'])
  expect(withTwins(['https://latent.space/*', 'https://www.latent.space/*'])).toEqual(['https://latent.space/*', 'https://www.latent.space/*'])
  expect(withTwins(['https://feeds.npr.org/*'])).toEqual(['https://feeds.npr.org/*'])
})

describe('accounts for the overview', () => {
  test('are told by the address of a profile, and nothing else is', () => {
    expect(accountOf('https://twitter.com/OpenAI')).toEqual({ site: 'x', handle: 'OpenAI' })
    expect(accountOf('https://www.instagram.com/openai/')).toEqual({ site: 'instagram', handle: 'openai' })
    expect(accountOf('https://www.linkedin.com/company/openai/posts/?feedView=all')).toEqual({ site: 'linkedin', handle: 'company/openai' })
    expect(accountOf('https://www.linkedin.com/in/some-one/')).toEqual({ site: 'linkedin', handle: 'in/some-one' })
    expect(accountOf('https://www.reddit.com/r/LocalLLaMA/')).toEqual({ site: 'reddit', handle: 'r/LocalLLaMA' })
    for (const url of ['https://x.com/home', 'https://www.instagram.com/explore/', 'https://www.linkedin.com/feed/', 'https://www.linkedin.com/jobs/view/1/', 'https://www.reddit.com/', 'https://www.youtube.com/@OpenAI']) {
      expect(accountOf(url)).toBeUndefined()
    }
    expect(classifyLink('https://www.stayingahead.ai/newsletter')).toMatchObject({ kind: 'tab', title: 'Staying Ahead', account: { site: 'web', handle: 'https://stayingahead.ai/daily-ai-updates' } })
    expect(classifyLink('https://x.com/OpenAI')).toMatchObject({ kind: 'tab', account: { site: 'x', handle: 'OpenAI' } })
  })

  test('are framed only from the hosts the manifest allows', async () => {
    const policy: string = (await Bun.file(new URL('../../static/manifest.json', import.meta.url)).json()).content_security_policy.extension_pages
    const allowed = policy.match(/frame-src ([^;]*)/)![1].split(' ')
    for (const account of AI_ACCOUNTS) {
      const embed = accountEmbed(account)
      if (account.site === 'linkedin' || account.site === 'reddit') expect(embed).toBeUndefined()
      else expect(allowed).toContain(new URL(embed!).origin)
      expect(accountOf(accountPage(account))).toEqual({ site: account.site, handle: account.handle })
    }
  })

  test('are kept once, whatever the case they are written in', () => {
    expect(addAccounts([{ site: 'x', handle: 'OpenAI' }], [{ site: 'x', handle: 'openai' }, { site: 'instagram', handle: 'openai' }, { site: 'instagram', handle: 'OpenAI' }])).toEqual([
      { site: 'x', handle: 'OpenAI' },
      { site: 'instagram', handle: 'openai' },
    ])
  })

  test('of the AI list are each there once, a card for each name', () => {
    expect(new Set(AI_ACCOUNTS.map(accountKey)).size).toBe(AI_ACCOUNTS.length)
    expect(AI_PACKS.map((pack) => peopleOf(packAccounts(pack)).length)).toEqual([18, 14, 17, 22, 4, 1, 5])
    expect(peopleOf(AI_ACCOUNTS)).toHaveLength(81)
    expect(peopleOf(AI_ACCOUNTS).find(({ name }) => name === 'Mistral AI')!.accounts.map(({ site }) => site)).toEqual(['x', 'linkedin', 'reddit'])
  })

  test('that were there before a list was added join its cards', () => {
    const before = [
      { site: 'instagram', handle: 'anthropicai', name: 'Anthropic', group: 'Anthropic' },
      { site: 'x', handle: 'SAMA' },
      { site: 'x', handle: 'nasa' },
    ] as const
    const people = peopleOf(addPack([...before], AI_ACCOUNTS))
    expect(people).toHaveLength(82)
    expect(people[0]).toMatchObject({ name: 'Anthropic', list: 'AI companies' })
    expect(people[0].accounts.map(({ site, handle }) => `${site} ${handle}`)).toEqual(['x AnthropicAI', 'instagram anthropicai', 'instagram claudeai', 'linkedin company/anthropicresearch'])
    expect(people[1]).toMatchObject({ name: 'Sam Altman', list: 'Leaders', accounts: [{ handle: 'SAMA' }] })
    expect(people[2]).toMatchObject({ name: '@nasa', accounts: [{ handle: 'nasa' }] })
  })
})

test('only web addresses are safe to open', () => {
  expect(safeUrl('javascript:alert(1)')).toBeUndefined()
  expect(safeUrl('data:text/html,x')).toBeUndefined()
  expect(safeUrl('/post/1', 'https://example.com/feed')).toBe('https://example.com/post/1')
})

test('a feed opens as its site, not as markup', () => {
  expect(sourcePage(makeSource({ site: 'rss', handle: 'https://openai.com/news/rss.xml' }))).toBe('https://openai.com/')
})

test('what Synora starts with is all usable', () => {
  for (const pack of STARTER_PACKS) for (const { url } of pack.links) expect([url, classifyLink(url)?.kind]).toEqual([url, 'feed'])
  const sites = [...DEFAULT_SITES, ...MORE_SITES]
  for (const { url } of sites) expect(safeUrl(url)).toBe(url)
  expect(new Set(sites.map(({ id }) => id)).size).toBe(sites.length)
  expect(STARTER_WORKSPACES.every(({ sites: panes }) => panes.length === 4)).toBe(true)
})

describe('the extension’s own sources', () => {
  const target = (link: string) => {
    const kind = classifyLink(link)
    return kind?.kind === 'feed' ? `${kind.target.site}:${kind.target.handle}` : kind?.kind
  }

  test('Hacker News, by its lists', () => {
    expect(target('news.ycombinator.com')).toBe('hackernews:top')
    expect(target('https://news.ycombinator.com/best')).toBe('hackernews:best')
    expect(target('https://news.ycombinator.com/item?id=1')).toBe('lookup')
  })

  test('GitHub, by a project’s releases or what is trending', () => {
    expect(target('https://github.com/ollama/ollama')).toBe('github:ollama/ollama')
    expect(target('https://github.com/ollama/ollama/releases/tag/v1')).toBe('github:ollama/ollama')
    expect(target('https://github.com/ollama/ollama/releases.atom')).toBe('github:ollama/ollama')
    expect(target('https://github.com/trending')).toBe('github:trending')
    expect(target('https://github.com/trending/Python?since=weekly&spoken_language_code=en')).toBe('github:trending/python?since=weekly')
    expect(target('https://github.com/ollama/ollama/commits/main.atom')).toBe('rss:https://github.com/ollama/ollama/commits/main.atom')
    for (const other of ['https://github.com/ollama', 'https://github.com/ollama/ollama/issues', 'https://github.com/topics/ai', 'https://github.com/trending/developers']) expect(target(other)).toBe('lookup')
  })

  test('Telegram, when it is a channel', () => {
    expect(target('https://t.me/telegram')).toBe('telegram:telegram')
    expect(target('t.me/s/durov/12')).toBe('telegram:durov')
    for (const other of ['https://t.me/+AbCdEf', 'https://t.me/joinchat/AbCdEf', 'https://t.me/share/url?url=x']) expect(target(other)).toBe('tab')
  })

  test('are named, and ask only for what they read', () => {
    expect(followWords('  “claude   code” ')).toMatchObject({ target: { site: 'words', handle: 'claude code' }, label: '“claude code”', origins: ['https://news.google.com/*', 'https://api.bsky.app/*'] })
    expect(followWords(' ?! ')).toBeUndefined()
    expect(makeSource({ site: 'words', handle: 'Anthropic' }).key).toBe('words:anthropic')
    expect(sourceName(makeSource({ site: 'github', handle: 'trending/c%2B%2B?since=weekly' }))).toBe('GitHub trending, c++, this week')
  })
})
