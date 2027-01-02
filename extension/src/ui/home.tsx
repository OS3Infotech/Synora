import { render } from 'preact'
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks'
import { hostLabel, siteLabels, sourceName, sourceOrigins, sourcePage, withTwins } from '../shared/links'
import { ask } from '../shared/messages'
import { askOrigins, missingOrigins, releaseOrigins } from '../shared/permissions'
import { counts } from '../shared/popularity'
import { isUnread, setSaved } from '../shared/posts-db'
import { postsChanged, updateState } from '../shared/store'
import type { Source, State, StoredPost } from '../shared/types'
import { openSite, PROBLEMS, WORDS_NOTE, type Here } from './actions'
import { CommandBar } from './command-bar'
import { Digest } from './digest'
import { Discover, TopicPacks } from './discover'
import { matchesPost, wordsOf } from './find'
import { useData, type Data } from './hooks'
import { SourceMinScore } from './less-noise'
import { wear } from './look'
import { Overview } from './overview'
import { DataNote, Icon, IconButton, Notice, plural, SiteMark, type IconName, type NoticeContent } from './parts'
import { dayLabel, Post } from './post'
import { Settings } from './settings'
import { SiteShelf, WorkspaceShelf } from './shelves'

type View = { kind: 'overview' } | { kind: 'discover' } | { kind: 'sites' } | { kind: 'all' } | { kind: 'unread' } | { kind: 'saved' } | { kind: 'topic'; topic: string } | { kind: 'source'; key: string }

const PAGE = 40

const sameView = (a: View, b: View) => JSON.stringify(a) === JSON.stringify(b)

/** The sites Chrome has yet to allow; for a source it stopped at, the address with or without www too. */
function useMissingOrigins(sources: Source[], status: State['status']): string[] {
  const stopped = sources.filter(({ key }) => status[key]?.error === 'permission').map(({ key }) => key).join('|')
  const [missing, setMissing] = useState<string[]>([])
  useEffect(() => {
    const look = () => void missingOrigins(
        sources.flatMap((source) => (stopped.split('|').includes(source.key) ? withTwins(sourceOrigins(source)) : sourceOrigins(source))),
      ).then(setMissing)
    look()
    chrome.permissions.onAdded.addListener(look)
    chrome.permissions.onRemoved.addListener(look)
    return () => {
      chrome.permissions.onAdded.removeListener(look)
      chrome.permissions.onRemoved.removeListener(look)
    }
  }, [sources, stopped])
  return missing
}

/** Moves the focus between posts, and works on the one that has it. */
function useFeedKeys(actions: { save: (key: string) => void; refresh: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (event.metaKey || event.ctrlKey || event.altKey || target.closest('input, select, textarea, dialog')) return
      const links = [...document.querySelectorAll<HTMLElement>('.post-link')]
      const at = links.findIndex((link) => link.closest('.post')!.contains(target))
      const go = (index: number) => {
        links[index]?.focus()
        links[index]?.closest('.post')?.scrollIntoView({ block: 'nearest' })
      }
      switch (event.key) {
        case '/':
          document.getElementById('command')?.focus()
          break
        case 'j':
          go(Math.min(at + 1, links.length - 1))
          break
        case 'k':
          go(Math.max(at - 1, 0))
          break
        case 'o':
          links[at]?.click()
          break
        case 's': {
          const key = links[at]?.closest<HTMLElement>('.post')?.dataset.key
          if (key) actions.save(key)
          break
        }
        case 'r':
          actions.refresh()
          break
        default:
          return
      }
      event.preventDefault()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [actions])
}

export function Home({ here }: { here: Here }) {
  const data = useData()
  return data ? <Loaded data={data} here={here} /> : <main class="loading" aria-busy="true" />
}

const NOTICE_MS = 8000

function Loaded({ data, here }: { data: Data; here: Here }) {
  const { state, posts, saved, openTabs } = data
  const { sources, status, settings } = state
  const [view, setView] = useState<View>({ kind: 'overview' })
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [notice, setNotice] = useState<NoticeContent>()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const missing = useMissingOrigins(sources, status)

  useEffect(() => wear(settings), [settings.look, settings.accent])

  // Good news goes by itself; a problem, or a notice with something to press, stays.
  useEffect(() => {
    if (notice?.tone !== 'good' || notice.actions?.length) return
    const timer = setTimeout(() => setNotice((now) => (now === notice ? undefined : now)), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  const byKey = useMemo(() => new Map(sources.map((source) => [source.key, source])), [sources])
  const topics = useMemo(() => [...new Set(sources.flatMap(({ topic }) => (topic ? [topic] : [])))].sort((a, b) => a.localeCompare(b)), [sources])
  const unreadBySource = useMemo(() => {
    const counts = new Map<string, number>()
    for (const post of posts) if (isUnread(post)) counts.set(post.source, (counts.get(post.source) ?? 0) + 1)
    return counts
  }, [posts])
  const unread = [...unreadBySource.values()].reduce((sum, count) => sum + count, 0)
  const savedKeys = useMemo(() => new Set(saved.map(({ key }) => key)), [saved])

  // A source or topic can go while it is shown.
  const gone = (view.kind === 'source' && !byKey.has(view.key)) || (view.kind === 'topic' && !topics.includes(view.topic))
  const current: View = gone ? { kind: 'all' } : view

  const shown = useMemo(() => {
    const words = wordsOf(query)
    const inView = (post: StoredPost) => {
      if (current.kind === 'unread') return isUnread(post)
      if (current.kind === 'topic') return byKey.get(post.source)?.topic === current.topic
      if (current.kind === 'source') return post.source === current.key
      return true
    }
    const nameOf = (post: StoredPost) => {
      const source = byKey.get(post.source)
      return source && sourceName(source, status[source.key])
    }
    return (current.kind === 'saved' ? saved : posts).filter((post) => inView(post) && matchesPost(post, nameOf(post), words))
  }, [posts, saved, query, byKey, status, JSON.stringify(current)])

  const go = useCallback((next: View) => {
    setView(next)
    setLimit(PAGE)
    window.scrollTo?.({ top: 0 })
  }, [])

  const onFilter = useCallback((words: string) => {
    setQuery(words)
    setLimit(PAGE)
    if (words) setView((now) => (now.kind === 'overview' || now.kind === 'discover' || now.kind === 'sites' ? { kind: 'all' } : now))
  }, [])

  const refresh = useCallback(async () => {
    setChecking(true)
    try {
      const keys = current.kind === 'source' ? [current.key] : undefined
      const { fresh, checked } = await ask('check', { keys })
      setNotice({ tone: 'good', text: !checked ? 'Checked a moment ago. Nothing new yet.' : fresh ? `${plural(fresh, 'new post')}.` : 'No new posts.' })
    } catch (error) {
      setNotice({ tone: 'problem', text: `The check did not finish: ${error instanceof Error ? error.message : error}` })
    } finally {
      setChecking(false)
    }
  }, [JSON.stringify(current)])

  const save = useCallback(async (post: StoredPost, on: boolean) => {
    await setSaved(post, on)
    await postsChanged()
  }, [])

  const open = useCallback(
    async (post: StoredPost) => {
      await ask('openPost', { url: post.url, windowId: here.windowId, homeTabId: here.tabId })
      if (isUnread(post)) await ask('read', { keys: [post.key] })
    },
    [here],
  )

  const keys = useMemo(
    () => ({
      save: (key: string) => {
        const post = shown.find((item) => item.key === key)
        if (post) void save(post, !savedKeys.has(key))
      },
      refresh: () => void refresh(),
    }),
    [shown, savedKeys, save, refresh],
  )
  useFeedKeys(keys)

  const source = current.kind === 'source' ? byKey.get(current.key) : undefined
  const isFeed = current.kind !== 'overview' && current.kind !== 'discover' && current.kind !== 'sites'
  const title =
    current.kind === 'all' || !isFeed ? 'Feed' : current.kind === 'unread' ? 'Unread' : current.kind === 'saved' ? 'Saved' : current.kind === 'topic' ? current.topic : sourceName(source!, status[source!.key])

  const navItem = (to: View, label: string, count?: number, icon?: IconName) => (
    <li key={JSON.stringify(to)}>
      <button type="button" aria-current={sameView(to, current) ? 'page' : undefined} onClick={() => go(to)}>
        {icon && <Icon name={icon} />}
        <span>{label}</span>
        {Boolean(count) && <span class="count">{count}</span>}
      </button>
    </li>
  )

  let day = ''
  return (
    <div class="home">
      <nav class="rail" aria-label="Feed">
        <h1 class="brand">
          <img src="/icons/48.png" alt="" width={24} height={24} /> Synora
        </h1>
        <ul>
          {navItem({ kind: 'overview' }, 'Overview', undefined, 'overview')}
          {navItem({ kind: 'all' }, 'Feed', undefined, 'feed')}
          {navItem({ kind: 'unread' }, 'Unread', unread, 'unread')}
          {navItem({ kind: 'saved' }, 'Saved', saved.length, 'bookmark')}
          {navItem({ kind: 'discover' }, 'Discover', undefined, 'discover')}
          {navItem({ kind: 'sites' }, 'Sites', undefined, 'sites')}
        </ul>
        <h2>Topics</h2>
        <ul>
          {topics.map((topic) => navItem({ kind: 'topic', topic }, topic, sources.reduce((sum, item) => sum + (item.topic === topic ? (unreadBySource.get(item.key) ?? 0) : 0), 0)))}
          <li>
            <button type="button" class="rail-add" onClick={() => go({ kind: 'discover' })}>
              <Icon name="plus" />
              <span>Add topics</span>
            </button>
          </li>
        </ul>
        {sources.length > 0 && (
          <>
            <h2>Sources</h2>
            <ul class="source-list">
              {[...sources]
                .sort((a, b) => sourceName(a, status[a.key]).localeCompare(sourceName(b, status[b.key])))
                .map((item) => (
                  <li key={item.key}>
                    <button type="button" aria-current={current.kind === 'source' && current.key === item.key ? 'page' : undefined} onClick={() => go({ kind: 'source', key: item.key })}>
                      <SiteMark title={sourceName(item, status[item.key])} url={sourcePage(item, status[item.key])} app={item.site} icons={settings.siteIcons} />
                      <span>{sourceName(item, status[item.key])}</span>
                      {status[item.key]?.error ? (
                        <span class="trouble" title={PROBLEMS[status[item.key].error!]}>
                          <Icon name="warn" />
                          <span class="visually-hidden">Has a problem</span>
                        </span>
                      ) : (
                        Boolean(unreadBySource.get(item.key)) && <span class="count">{unreadBySource.get(item.key)}</span>
                      )}
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
        <button type="button" class="rail-foot" onClick={() => setSettingsOpen(true)}>
          <Icon name="settings" /> Settings
        </button>
      </nav>

      <main data-view={isFeed ? 'feed' : current.kind}>
        <CommandBar state={state} posts={posts} here={here} show={setNotice} onFilter={onFilter} />
        {notice && <Notice {...notice} onClose={() => setNotice(undefined)} />}

        {current.kind !== 'sites' && missing.length > 0 && (
          <Notice
            tone="problem"
            text={`Chrome has to let Synora read ${missing.length === 1 ? hostLabel(missing[0].replace('*', '')) : `${missing.length} sites`} before their posts can show.`}
            actions={[{ label: 'Allow', run: () => void askOrigins(withTwins(missing)) }]}
          />
        )}

        <Overview
          state={state}
          posts={posts}
          here={here}
          show={setNotice}
          hidden={current.kind !== 'overview'}
          onOpenPost={(post) => void open(post)}
          onFeed={() => go({ kind: 'all' })}
          onDiscover={() => go({ kind: 'discover' })}
        />

        {current.kind === 'discover' && <Discover state={state} here={here} show={setNotice} />}

        {current.kind === 'sites' && (
          <>
            <WorkspaceShelf state={state} openTabs={openTabs} here={here} show={setNotice} />
            <SiteShelf state={state} openTabs={openTabs} here={here} show={setNotice} besideTabId={here.tabId === undefined ? undefined : async () => here.tabId} besideLabel="beside Synora" />
          </>
        )}

        {settings.digest && current.kind === 'all' && !query && <Digest posts={posts} byKey={byKey} state={state} onOpen={(post) => void open(post)} />}

        {isFeed && (
          <section class="feed" aria-labelledby="feed-title">
            <header class="feed-head">
              <h2 id="feed-title">{title}</h2>
              {query && (
                <button type="button" class="chip" onClick={() => onFilter('')}>
                  “{query}” <Icon name="close" />
                </button>
              )}
              <span class="spacer" />
              {unread > 0 && current.kind !== 'saved' && (
                <button
                  type="button"
                  class="link-button"
                  onClick={() => void ask('read', { keys: current.kind === 'all' || current.kind === 'unread' ? undefined : shown.map(({ key }) => key) })}
                >
                  <Icon name="check" /> Mark all read
                </button>
              )}
              {sources.length > 0 && (
                <button type="button" class="link-button" disabled={checking} onClick={() => void refresh()}>
                  <Icon name="refresh" /> {checking ? 'Checking…' : 'Check now'}
                </button>
              )}
            </header>

            {source && <SourceDetails source={source} data={data} here={here} show={setNotice} onGone={() => go({ kind: 'all' })} />}

            {!sources.length && current.kind !== 'saved' && <FirstRun state={state} show={setNotice} />}
            {sources.length > 0 && !shown.length && (
              <p class="empty">
                {query
                  ? `No posts here have “${query}”.`
                  : current.kind === 'unread'
                    ? 'You’re all caught up.'
                    : current.kind === 'saved'
                      ? 'Nothing saved yet. Use the bookmark on a post, or press S.'
                      : source?.minScore && status[source.key]?.lastSuccessAt
                        ? `None of its posts has ${source.minScore.toLocaleString('en-US')} ${counts(source)} yet.`
                        : 'No posts yet. They show here after the first check.'}
              </p>
            )}

            {shown.slice(0, limit).map((post) => {
              const label = dayLabel(post.createdAtMs)
              const heading = label !== day
              day = label
              return (
                <div key={`${post.source}|${post.key}`}>
                  {heading && <h3 class="day">{label}</h3>}
                  <Post
                    post={post}
                    source={byKey.get(post.source)}
                    status={status[post.source]}
                    icons={settings.siteIcons}
                    saved={savedKeys.has(post.key)}
                    onOpen={(item) => void open(item)}
                    onSave={(item, on) => void save(item, on)}
                    onSource={(key) => go({ kind: 'source', key })}
                  />
                </div>
              )
            })}
            {shown.length > limit && (
              <button type="button" class="button more-posts" onClick={() => setLimit(limit + PAGE)}>
                Show older posts
              </button>
            )}
            {shown.length > 0 && (
              <p class="keys quiet">
                <kbd>J</kbd> next <kbd>K</kbd> previous <kbd>O</kbd> open <kbd>S</kbd> save <kbd>R</kbd> check <kbd>/</kbd> search
              </p>
            )}
          </section>
        )}
      </main>
      {settingsOpen && <Settings state={state} onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}

function SourceDetails({ source, data, here, show, onGone }: { source: Source; data: Data; here: Here; show: (notice: NoticeContent | undefined) => void; onGone: () => void }) {
  const status = data.state.status[source.key]
  const name = sourceName(source, status)
  const change = (patch: Partial<Source>) => updateState('sources', (sources) => sources.map((item) => (item.key === source.key ? { ...item, ...patch } : item)))
  const stop = async () => {
    await ask('unfollow', { key: source.key })
    await releaseOrigins(withTwins(sourceOrigins(source)), withTwins(data.state.sources.filter(({ key }) => key !== source.key).flatMap(sourceOrigins)))
    show({ tone: 'good', text: `You no longer follow ${name}.` })
    onGone()
  }
  return (
    <div class="source-details">
      <span class="quiet">
        {siteLabels[source.site]}
        {status?.lastSuccessAt ? ` · read ${new Date(status.lastSuccessAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : ' · not read yet'}
      </span>
      <label>
        <span>Name</span>
        {/* Emptied, it is called what its site calls it again. */}
        <input type="text" key={`${source.key}|${name}`} defaultValue={name} maxLength={80} onChange={(event) => void change({ name: event.currentTarget.value.trim() || undefined })} />
      </label>
      <label>
        <span>Topic</span>
        <input type="text" list="topics" key={source.key} defaultValue={source.topic} placeholder="None" maxLength={60} onChange={(event) => void change({ topic: event.currentTarget.value.trim() || undefined })} />
        <datalist id="topics">
          {[...new Set(data.state.sources.flatMap(({ topic }) => topic ?? []))].map((topic) => (
            <option key={topic} value={topic} />
          ))}
        </datalist>
      </label>
      <SourceMinScore source={source} name={name} posts={data.posts} />
      <button type="button" class="link-button" onClick={() => void openSite(sourcePage(source, status), name, here, show)}>
        <Icon name="external" /> Open its page
      </button>
      <button type="button" class="link-button danger" onClick={() => void stop()}>
        Stop following
      </button>
      {status?.error && status.error !== 'permission' && <p class="problem">The last check didn’t work. {PROBLEMS[status.error]}</p>}
      {!status?.error && Boolean(status?.missed?.length) && <p class="problem">{status!.missed!.join(' and ')} did not answer the last check. The rest is up to date.</p>}
      {source.site === 'words' && <p class="quiet">{WORDS_NOTE}</p>}
    </div>
  )
}

function FirstRun({ state, show }: { state: State; show: (notice: NoticeContent | undefined) => void }) {
  return (
    <div class="first-run">
      <h3>Fill your feed</h3>
      <p>
        Pick the topics you care about. Or paste a link in the box at the top: blogs, newsletters, Medium, Substack, WordPress, Bluesky, Mastodon, GitHub projects and public Telegram channels show their posts here. Words you type there can be followed too.
      </p>
      <TopicPacks state={state} show={show} />
      <p class="quiet">
        <DataNote />
      </p>
    </div>
  )
}

export async function start(root: HTMLElement) {
  const tab = await chrome.tabs.getCurrent()
  const windowId = tab?.windowId ?? (await chrome.windows.getCurrent()).id!
  render(<Home here={{ windowId, tabId: tab?.id }} />, root)
}
