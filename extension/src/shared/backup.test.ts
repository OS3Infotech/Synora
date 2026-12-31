import { describe, expect, test } from 'bun:test'
import { makeBackup, mergeImport, readBackup } from './backup'
import { DEFAULT_SITES } from './sites'
import { DEFAULT_SETTINGS, type State } from './types'

const desktop = (watch: unknown, bookmarks: unknown = []) => JSON.stringify({ kind: 'nora-settings', version: 1, settings: {}, bookmarks, watch })

describe('a backup of the desktop app', () => {
  test('brings its open sources to the feed, X and Reddit to the overview, and the other social ones to the sites', () => {
    const imported = readBackup(
      desktop(
        {
          profiles: [
            { site: 'rss', handle: 'https://huggingface.co/blog/feed.xml', name: 'Hugging Face Blog', timeline: 'Open-Source LLMs' },
            { site: 'bluesky', handle: 'bsky.app', checkIntervalMinutes: 30 },
            { site: 'x', handle: 'nasa', name: 'NASA' },
            { site: 'reddit', handle: 'r/LocalLLaMA' },
            { site: 'tiktok', handle: 'nasa' },
          ],
          timelines: [{ name: 'Open-Source LLMs' }],
        },
        [{ url: 'https://claude.ai', title: 'Claude' }],
      ),
    )
    expect(imported.sources.map(({ key, name, topic, checkIntervalMinutes }) => ({ key, name, topic, checkIntervalMinutes }))).toEqual([
      { key: 'rss:https://huggingface.co/blog/feed.xml', name: 'Hugging Face Blog', topic: 'Open-Source LLMs', checkIntervalMinutes: undefined },
      { key: 'bluesky:bsky.app', name: undefined, topic: undefined, checkIntervalMinutes: 30 },
    ])
    expect(imported.sites).toEqual([
      { title: '@nasa · TikTok', url: 'https://www.tiktok.com/@nasa' },
      { title: 'Claude', url: 'https://claude.ai/' },
    ])
    expect(imported.accounts).toEqual([
      { site: 'x', handle: 'nasa', name: 'NASA' },
      { site: 'reddit', handle: 'r/LocalLLaMA', name: undefined },
    ])
    expect(imported.skipped).toBe(0)
  })

  test('leaves out what is not a web address or not a source', () => {
    const imported = readBackup(
      desktop(
        { profiles: [{ site: 'rss', handle: 'javascript:alert(1)//' }, { site: 'constructor', handle: 'a' }, { site: 'x', handle: '../settings' }, 7, { site: 'medium', handle: '@ev' }] },
        [{ url: 'javascript:alert(1)' }, { url: 'nora://feed' }],
      ),
    )
    expect(imported.sources.map(({ key }) => key)).toEqual(['medium:@ev'])
    expect(imported.sites).toEqual([])
    expect(imported.skipped).toBe(6)
  })

  test('says so when the file is something else', () => {
    expect(() => readBackup('hello')).toThrow('not a Synora backup')
    expect(() => readBackup('{"kind":"other"}')).toThrow('not a Synora backup')
    expect(() => readBackup(desktop({}))).toThrow('no sources')
  })
})

test('an OPML file keeps its folders as topics', () => {
  const imported = readBackup(`<?xml version="1.0"?><opml version="2.0"><body>
    <outline text="Tech"><outline text="A &amp; B" type="rss" xmlUrl="https://a.example/index" htmlUrl="https://a.example/"/></outline>
    <outline text="NASA" htmlUrl="https://x.com/nasa"/>
    <outline text="Ev" htmlUrl="https://medium.com/@ev" xmlUrl="https://medium.com/feed/@ev"/>
  </body></opml>`)
  expect(imported.sources.map(({ key, name, topic, url }) => ({ key, name, topic, url }))).toEqual([
    { key: 'rss:https://a.example/index', name: 'A & B', topic: 'Tech', url: 'https://a.example/' },
    { key: 'medium:@ev', name: 'Ev', topic: undefined, url: undefined },
  ])
  expect(imported.accounts).toEqual([{ site: 'x', handle: 'nasa', name: 'NASA' }])
})

test('Synora reads back its own backup, and adds nothing twice', () => {
  const state: State = {
    ...mergeImport({ sources: [], accounts: [{ site: 'linkedin', handle: 'company/openai', name: 'OpenAI', group: 'OpenAI', list: 'AI companies' }], sites: DEFAULT_SITES, workspaces: [] }, readBackup(desktop({ profiles: [{ site: 'medium', handle: '@ev', timeline: 'Essays' }] }))),
    workspaces: [{ id: '1', name: 'Morning', layout: 'tiles', sites: [{ title: 'X', url: 'https://x.com/home' }] }],
    status: {},
    settings: DEFAULT_SETTINGS,
  }
  const again = readBackup(makeBackup(state))
  expect(again.skipped).toBe(0)
  expect(again.sources[0]).toMatchObject({ key: 'medium:@ev', topic: 'Essays' })
  expect(again.accounts).toEqual(state.accounts)
  const madeUp = readBackup(JSON.stringify({ kind: 'synora-extension', accounts: [{ site: 'x', handle: '../settings' }, { site: 'vk', handle: 'a' }, { site: 'constructor', handle: 'a' }, { site: 'instagram', handle: 'openai' }] }))
  expect(madeUp.accounts.map(({ handle }) => handle)).toEqual(['openai'])
  expect(madeUp.skipped).toBe(3)
  expect(again.workspaces[0]).toMatchObject({ name: 'Morning', layout: 'tiles', sites: state.workspaces[0].sites })
  expect(mergeImport(state, again)).toEqual({ sources: state.sources, accounts: state.accounts, sites: state.sites, workspaces: state.workspaces })
})

test('followed words, Hacker News, GitHub and Telegram come back from a backup, and made-up ones do not', () => {
  const sources = [
    { site: 'words', handle: 'Claude Code', name: 'Claude', topic: 'AI' },
    { site: 'hackernews', handle: 'top', minScore: 100 },
    { site: 'github', handle: 'trending/python?since=weekly' },
    { site: 'github', handle: 'ollama/ollama' },
    { site: 'telegram', handle: 'telegram' },
  ]
  const read = (all: unknown[]) => readBackup(JSON.stringify({ kind: 'synora-extension', version: 1, sources: all }))
  const back = read(sources)
  expect(back.sources.map(({ key }) => key)).toEqual(['words:claude code', 'hackernews:top', 'github:trending/python?since=weekly', 'github:ollama/ollama', 'telegram:telegram'])
  expect(back.sources[0]).toMatchObject({ name: 'Claude', topic: 'AI', handle: 'Claude Code' })
  expect(back.sources[1].minScore).toBe(100)
  expect(read([{ site: 'bluesky', handle: 'bsky.app', minScore: 'lots' }]).sources[0].minScore).toBeUndefined()
  expect(read([...sources, { site: 'github', handle: '../login' }, { site: 'telegram', handle: 'a b' }, { site: 'hackernews', handle: 'nothing' }, { site: 'words', handle: '?!' }]).skipped).toBe(4)
})
