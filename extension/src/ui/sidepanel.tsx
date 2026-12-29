import { render } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { classifyLink, hostLabel, sourceName, type LinkKind } from '../shared/links'
import { ask } from '../shared/messages'
import { askPermission } from '../shared/permissions'
import { isUnread } from '../shared/posts-db'
import type { StoredPost } from '../shared/types'
import { followLink, saveLink, showAccount, type Here } from './actions'
import { useData, useOpenNow, usePermission, type Data } from './hooks'
import { Icon, IconButton, Notice, plural, SiteMark, TabsNote, type NoticeContent } from './parts'
import { SiteShelf, WorkspaceShelf } from './shelves'
import { splitText } from './post'

const activeTab = async (windowId: number) => (await chrome.tabs.query({ active: true, windowId }))[0]

export function SidePanel({ here }: { here: Here }) {
  const data = useData()
  return data ? <Loaded data={data} here={here} /> : <main class="loading" aria-busy="true" />
}

/** Follow or keep the page beside the panel. */
function ThisPage({ here, show }: { here: Here; show: (notice: NoticeContent | undefined) => void }) {
  const [link, setLink] = useState<LinkKind>()
  const [explaining, setExplaining] = useState(false)
  const seesTabs = usePermission('tabs')
  useEffect(() => {
    // The page it was about is no longer the one in front.
    const forget = () => {
      setLink(undefined)
      setExplaining(false)
    }
    chrome.tabs.onActivated.addListener(forget)
    return () => chrome.tabs.onActivated.removeListener(forget)
  }, [])
  const look = async () => {
    setExplaining(false)
    if (!(await askPermission('tabs'))) {
      show({ tone: 'problem', text: 'Chrome has to let Synora see your tabs to know which page this is. You can paste its address on the home tab instead.' })
      return
    }
    const url = (await activeTab(here.windowId))?.url
    const found = url && /^https?:/.test(url) ? classifyLink(url) : undefined
    if (found) setLink(found)
    else show({ tone: 'problem', text: 'This page can’t be added.' })
  }
  if (explaining) {
    return (
      <div class="this-page">
        <TabsNote onContinue={() => void look()} onCancel={() => setExplaining(false)} />
      </div>
    )
  }
  if (!link) {
    return (
      <button type="button" class="button wide" onClick={() => (seesTabs ? void look() : setExplaining(true))}>
        <Icon name="plus" /> Add this page
      </button>
    )
  }
  const done = () => setLink(undefined)
  return (
    <div class="this-page">
      <p>
        {link.kind === 'tab' && link.account
          ? `Show ${link.title} on Synora’s overview, or keep the page as a site?`
          : link.kind === 'tab'
          ? `${link.siteName} posts can't show in the feed. Synora can keep this page and open it in one click.`
          : link.kind === 'feed'
            ? `Show posts from ${link.label} (${link.siteName}) in your feed?`
            : `Look for a feed on ${link.host}, or keep the page as a site?`}
      </p>
      <div class="row">
        {link.kind !== 'tab' && (
          <button
            type="button"
            class="button primary"
            onClick={() => {
              void followLink(link, here, show)
              done()
            }}
          >
            {link.kind === 'feed' ? 'Follow' : 'Look for a feed'}
          </button>
        )}
        {link.kind === 'tab' && link.account && (
          <button
            type="button"
            class="button primary"
            onClick={() => {
              void showAccount(link.account!, show)
              done()
            }}
          >
            Show on the overview
          </button>
        )}
        <button
          type="button"
          class="button"
          onClick={() => {
            void saveLink(link, show)
            done()
          }}
        >
          Save as a site
        </button>
        <IconButton icon="close" label="Cancel" onClick={done} />
      </div>
    </div>
  )
}

function Loaded({ data, here }: { data: Data; here: Here }) {
  const { state, posts, openTabs } = data
  const [notice, setNotice] = useState<NoticeContent>()
  const seesTabs = usePermission('tabs')
  const openNow = useOpenNow(data, here.windowId, seesTabs)
  const byKey = useMemo(() => new Map(state.sources.map((source) => [source.key, source])), [state.sources])
  const unread = useMemo(() => posts.filter(isUnread), [posts])

  const go = async (tabId: number, windowId: number) => {
    await chrome.tabs.update(tabId, { active: true })
    await chrome.windows.update(windowId, { focused: true })
  }
  const open = async (post: StoredPost) => {
    await ask('openPost', { url: post.url, windowId: here.windowId })
    await ask('read', { keys: [post.key] })
  }

  return (
    <main class="panel">
      <header class="panel-head">
        <h1 class="brand">
          <img src="/icons/48.png" alt="" width={20} height={20} /> Synora
        </h1>
        <button type="button" class="button" onClick={() => void ask('openHome', { windowId: here.windowId })}>
          <Icon name="home" /> Home
        </button>
      </header>
      {notice && <Notice {...notice} onClose={() => setNotice(undefined)} />}
      <ThisPage here={here} show={setNotice} />

      {openNow.length > 0 && (
        <section class="shelf" aria-labelledby="open-title">
          <header>
            <h2 id="open-title">Open now</h2>
          </header>
          <ul class="open-now">
            {openNow.map((tab) => (
              <li key={tab.tabId} data-active={tab.active || undefined}>
                <button type="button" onClick={() => void go(tab.tabId, tab.windowId)}>
                  <SiteMark title={hostLabel(tab.url)} url={tab.url} icons={state.settings.siteIcons} />
                  <span>{tab.title}</span>
                </button>
                <IconButton icon="close" label={`Close ${tab.title}`} onClick={() => void chrome.tabs.remove(tab.tabId)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <WorkspaceShelf state={state} openTabs={openTabs} here={here} show={setNotice} />
      <SiteShelf state={state} openTabs={openTabs} here={here} show={setNotice} besideTabId={async () => (await activeTab(here.windowId))?.id} besideLabel="beside this page" />

      <section class="shelf" aria-labelledby="unread-title">
        <header>
          <h2 id="unread-title">{unread.length ? plural(unread.length, 'unread post') : 'Unread'}</h2>
          {unread.length > 0 && (
            <button type="button" class="link-button" onClick={() => void ask('read', {})}>
              Mark all read
            </button>
          )}
        </header>
        {unread.length ? (
          <ul class="unread">
            {unread.slice(0, 20).map((post) => {
              const { title, body } = splitText(post)
              const source = byKey.get(post.source)
              return (
                <li key={post.key}>
                  <button type="button" onClick={() => void open(post)}>
                    <span class="quiet">{source ? sourceName(source, state.status[source.key]) : post.handle}</span>
                    <span class="unread-title">{title || body || 'A post with pictures'}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p class="empty">You’re all caught up.</p>
        )}
      </section>
    </main>
  )
}

export async function start(root: HTMLElement) {
  render(<SidePanel here={{ windowId: (await chrome.windows.getCurrent()).id! }} />, root)
}
