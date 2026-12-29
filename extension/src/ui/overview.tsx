/** The overview: accounts of all the sites next to each other, and the latest from the feeds beside them. */
import { useState } from 'preact/hooks'
import { ACCOUNT_SITES, accountEmbed, accountKey, accountName, accountPage, addAccounts, AI_ACCOUNTS } from '../shared/accounts'
import { sourceName } from '../shared/links'
import { isUnread } from '../shared/posts-db'
import { updateState } from '../shared/store'
import type { Account, AccountSite, State, StoredPost } from '../shared/types'
import { openSite, type Here, type Show } from './actions'
import { Icon, IconButton } from './parts'
import { splitText } from './post'
import { formatPostAge } from '@/lib/watch/posts'

type Filter = { site?: AccountSite | 'feeds'; group?: string }

const FEED_ROWS = 12

interface Props {
  state: State
  posts: StoredPost[]
  here: Here
  show: Show
  /** Kept in the page while another view is shown, so that the frames are not asked for again each time. */
  hidden: boolean
  onOpenPost: (post: StoredPost) => void
  onFeed: () => void
}

export function Overview({ state, posts, here, show, hidden, onOpenPost, onFeed }: Props) {
  const [filter, setFilter] = useState<Filter>({})
  const { accounts, sources } = state
  const groups = [...new Set(accounts.flatMap(({ group }) => group ?? []))]
  const sites = (Object.keys(ACCOUNT_SITES) as AccountSite[]).filter((site) => accounts.some((account) => account.site === site))
  // What was chosen can be gone by now.
  const site = filter.site === 'feeds' ? (sources.length ? 'feeds' : undefined) : sites.find((item) => item === filter.site)
  const group = groups.find((item) => item === filter.group)
  const inFilter = (account: Account) => (!site || account.site === site) && (!group || account.group === group)

  const chip = (label: string, chosen: boolean, next: Filter) => (
    <button type="button" class="chip" key={label} aria-pressed={chosen} onClick={() => setFilter(next)}>
      {label}
    </button>
  )

  return (
    <section class="overview" aria-labelledby="overview-title" hidden={hidden}>
      <header class="overview-head">
        <h2 id="overview-title">Overview</h2>
        {accounts.length > 0 && (
          <div class="filters">
            <div class="chips" role="group" aria-label="Site">
              {chip('All sites', !site, { group })}
              {sites.map((item) => chip(ACCOUNT_SITES[item], site === item, { site: item, group }))}
              {sources.length > 0 && chip('Blogs', site === 'feeds', { site: 'feeds' })}
            </div>
            {groups.length > 1 && site !== 'feeds' && (
              <div class="chips" role="group" aria-label="Who">
                {chip('Everyone', !group, { site })}
                {groups.map((item) => chip(item, group === item, { site, group: item }))}
              </div>
            )}
          </div>
        )}
      </header>

      {!accounts.length && <Start />}

      <div class="board">
        {accounts.map((account) => (
          <AccountCard key={accountKey(account)} account={account} hidden={!inFilter(account)} here={here} show={show} />
        ))}
        {sources.length > 0 && (
          <article class="card" hidden={Boolean(group) || (Boolean(site) && site !== 'feeds')}>
            <header>
              <h3>
                Blogs and newsletters
                <span class="quiet">Your feed</span>
              </h3>
              <IconButton icon="external" label="Open the whole feed" onClick={onFeed} />
            </header>
            <ul class="headlines">
              {posts.slice(0, FEED_ROWS).map((post) => {
                const source = sources.find(({ key }) => key === post.source)
                const { title, body } = splitText(post)
                return (
                  <li key={post.key}>
                    <button type="button" data-unread={isUnread(post) || undefined} onClick={() => onOpenPost(post)}>
                      <span class="headline">{title || body || 'A post with pictures'}</span>
                      <span class="quiet">
                        {source ? sourceName(source, state.status[source.key]) : post.handle} · {formatPostAge(post.createdAtMs, Date.now())}
                      </span>
                    </button>
                  </li>
                )
              })}
              {!posts.length && <li class="empty">No posts yet.</li>}
            </ul>
          </article>
        )}
      </div>
    </section>
  )
}

function AccountCard({ account, hidden, here, show }: { account: Account; hidden: boolean; here: Here; show: Show }) {
  const [asked, setAsked] = useState(0)
  const name = accountName(account)
  const siteName = ACCOUNT_SITES[account.site]
  const embed = accountEmbed(account)
  const open = (beside: boolean) => void openSite(accountPage(account), `${name} on ${siteName}`, here, show, beside ? here.tabId : undefined)
  return (
    <article class="card" data-site={account.site} hidden={hidden}>
      <header>
        <h3>
          {name}
          <span class="quiet">{siteName}</span>
        </h3>
        {embed && <IconButton icon="refresh" label={`Load ${name} on ${siteName} again`} onClick={() => setAsked(asked + 1)} />}
        <IconButton icon="external" label={`Open ${name} on ${siteName}`} onClick={() => open(false)} />
        <IconButton
          icon="close"
          label={`Remove ${name} on ${siteName}`}
          onClick={() => void updateState('accounts', (all) => all.filter((item) => accountKey(item) !== accountKey(account)))}
        />
      </header>
      {embed ? (
        <iframe
          key={asked}
          src={embed}
          title={`Latest posts of ${name} on ${siteName}`}
          loading="lazy"
          referrerpolicy="no-referrer"
          // It can't take the place of the page it is in; its links open in tabs of their own.
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        />
      ) : (
        <div class="card-note">
          <p>LinkedIn doesn’t let other pages show a company’s posts. They open next to Synora instead.</p>
          <button type="button" class="button" onClick={() => open(true)}>
            <Icon name="beside" /> Open posts
          </button>
        </div>
      )}
    </article>
  )
}

function Start() {
  return (
    <div class="first-run">
      <h3>See everyone in one place</h3>
      <p>Paste a link to a profile on X or Instagram, or to a company on LinkedIn, in the box at the top. Its latest posts show here, next to the others.</p>
      <ul>
        <li>
          <button type="button" class="pack" onClick={() => void updateState('accounts', (accounts) => addAccounts(accounts, AI_ACCOUNTS))}>
            <strong>AI companies</strong>
            <span class="quiet">OpenAI, Anthropic and Google DeepMind on X, Instagram and LinkedIn</span>
            <span class="add">Add {AI_ACCOUNTS.length} accounts</span>
          </button>
        </li>
      </ul>
      <p class="quiet">X and Instagram load inside this page, so they see your visit as they do on their own sites, signed in if you are.</p>
    </div>
  )
}
