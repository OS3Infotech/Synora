/** The overview: a card for everyone on X, Instagram, LinkedIn and Reddit, and the latest from the feeds beside them. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { ACCOUNT_SITES, accountEmbed, accountKey, accountPage, peopleOf, type Person } from '../shared/accounts'
import { sourceName } from '../shared/links'
import { isUnread } from '../shared/posts-db'
import { updateState } from '../shared/store'
import type { Account, AccountSite, State, StoredPost } from '../shared/types'
import { openSite, type Here, type Show } from './actions'
import { AccountPacks } from './discover'
import { Icon, IconButton, SiteMark } from './parts'
import { splitText } from './post'
import { SocialStrip } from './social'
import { formatPostAge } from '@/lib/watch/posts'

type Filter = { site?: AccountSite | 'feeds'; list?: string }

/** A page on each site, for its mark. */
const SITE_PAGES: Record<AccountSite, string> = {
  x: 'https://x.com/',
  instagram: 'https://www.instagram.com/',
  linkedin: 'https://www.linkedin.com/',
  reddit: 'https://www.reddit.com/',
  web: 'https://stayingahead.ai/',
}

const FEED_ROWS = 12
const OTHERS = 'Others'
/** How long a card has to be in sight before it loads, so that scrolling past many asks for none of them. */
const DWELL_MS = 350

interface Props {
  state: State
  posts: StoredPost[]
  here: Here
  show: Show
  /** Kept in the page while another view is shown, so that the frames are not asked for again each time. */
  hidden: boolean
  onOpenPost: (post: StoredPost) => void
  onFeed: () => void
  onDiscover: () => void
}

export function Overview({ state, posts, here, show, hidden, onOpenPost, onFeed, onDiscover }: Props) {
  const [filter, setFilter] = useState<Filter>({})
  const { accounts, sources } = state
  const people = useMemo(() => peopleOf(accounts), [accounts])
  const named = [...new Set(people.flatMap(({ list }) => list ?? []))]
  const lists = named.length && people.some(({ list }) => !list) ? [...named, OTHERS] : named
  const sites = (Object.keys(ACCOUNT_SITES) as AccountSite[]).filter((site) => accounts.some((account) => account.site === site))
  // What was chosen can be gone by now.
  const site = filter.site === 'feeds' ? (sources.length ? 'feeds' : undefined) : sites.find((item) => item === filter.site)
  const list = lists.find((item) => item === filter.list)
  const inFilter = (person: Person) =>
    site !== 'feeds' && (!site || person.accounts.some((account) => account.site === site)) && (!list || (person.list ?? OTHERS) === list)

  const chip = (label: string, chosen: boolean, next: Filter, on?: AccountSite) => (
    <button type="button" class="chip" key={label} aria-pressed={chosen} onClick={() => setFilter(next)}>
      {on && on !== 'web' && <SiteMark title={label} url={SITE_PAGES[on]} icons={state.settings.siteIcons} />}
      {label}
    </button>
  )

  return (
    <section class="overview" aria-labelledby="overview-title" hidden={hidden}>
      <SocialStrip state={state} here={here} show={show} />
      <header class="overview-head">
        <div class="overview-title">
          <h2 id="overview-title">People and companies</h2>
          {accounts.length > 0 && (
            <button type="button" class="link-button" onClick={onDiscover}>
              <Icon name="plus" /> Add accounts
            </button>
          )}
        </div>
        {accounts.length > 0 && (
          <div class="filters">
            <div class="chips" role="group" aria-label="Site">
              {chip('All sites', !site, { list })}
              {sites.map((item) => chip(ACCOUNT_SITES[item], site === item, { site: item, list }, item))}
              {sources.length > 0 && chip('Blogs', site === 'feeds', { site: 'feeds' })}
            </div>
            {lists.length > 1 && site !== 'feeds' && (
              <div class="chips" role="group" aria-label="Who">
                {chip('Everyone', !list, { site })}
                {lists.map((item) => chip(item, list === item, { site, list: item }))}
              </div>
            )}
          </div>
        )}
      </header>

      {!accounts.length && <Welcome state={state} show={show} />}
      {accounts.some(accountEmbed) && (!site || site === 'x' || site === 'instagram') && (
        <p class="quiet overview-note">X and Instagram limit how often posts load. If a card says “Rate limit exceeded” or “refused to connect”, wait a few minutes and load it again.</p>
      )}

      <div class="board">
        {sources.length > 0 && (
          <article class="card" hidden={Boolean(list) || (Boolean(site) && site !== 'feeds')}>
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
        {people.map((person) => (
          <PersonCard key={person.id} person={person} site={site === 'feeds' ? undefined : site} hidden={!inFilter(person)} icons={state.settings.siteIcons} here={here} show={show} />
        ))}
      </div>
    </section>
  )
}

/** Whether the card is in sight, or about to be, and has been for a moment. */
function useInSight() {
  const card = useRef<HTMLElement>(null)
  const [inSight, setInSight] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const observer = new IntersectionObserver(
      (entries) => {
        clearTimeout(timer)
        if (entries.at(-1)!.isIntersecting) timer = setTimeout(() => setInSight(true), DWELL_MS)
        else setInSight(false)
      },
      { rootMargin: '150px' },
    )
    observer.observe(card.current!)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [])
  return { card, inSight }
}

function PersonCard({ person, site, hidden, icons, here, show }: { person: Person; site?: AccountSite; hidden: boolean; icons: boolean; here: Here; show: Show }) {
  const { card, inSight } = useInSight()
  const [chosen, setChosen] = useState<string>()
  const [asked, setAsked] = useState<Record<string, number>>({})
  // Once loaded, a frame stays, so that going back to it asks its site for nothing.
  const loaded = useRef(new Set<string>()).current
  const { name } = person
  const accounts = person.accounts.filter((account) => !site || account.site === site)
  const current = accounts.find((account) => accountKey(account) === chosen) ?? accounts[0] ?? person.accounts[0]
  const currentKey = accountKey(current)
  const embed = accountEmbed(current)
  if (inSight && !hidden && embed) loaded.add(currentKey)
  const siteName = ACCOUNT_SITES[current.site]
  const siteLabel = (account: Account) => {
    const same = person.accounts.filter((item) => item.site === account.site).length > 1
    return same ? `${ACCOUNT_SITES[account.site]} ${account.handle}` : ACCOUNT_SITES[account.site]
  }
  const open = (beside: boolean) => void openSite(accountPage(current), `${name} on ${siteName}`, here, show, beside ? here.tabId : undefined)

  return (
    <article ref={card} class="card" data-compact={!accounts.some(accountEmbed) || undefined} hidden={hidden}>
      <header>
        {accounts.length < 2 && <SiteMark title={siteName} url={accountPage(current)} icons={icons} />}
        <h3 title={name}>
          {name}
          {accounts.length < 2 && <span class="quiet">{siteLabel(current)}</span>}
        </h3>
        {embed && <IconButton icon="refresh" label={`Load ${name} on ${siteName} again`} onClick={() => setAsked({ ...asked, [currentKey]: (asked[currentKey] ?? 0) + 1 })} />}
        <IconButton icon="external" label={`Open ${name} on ${siteName}`} onClick={() => open(false)} />
        <IconButton
          icon="close"
          label={`Remove ${name}`}
          onClick={() => {
            const gone = new Set(person.accounts.map(accountKey))
            void updateState('accounts', (all) => all.filter((item) => !gone.has(accountKey(item))))
          }}
        />
      </header>
      {accounts.length > 1 && (
        <div class="card-sites" role="group" aria-label={`${name}’s accounts`}>
          {accounts.map((account) => (
            <button type="button" key={accountKey(account)} aria-pressed={account === current} aria-label={`${name} on ${siteLabel(account)}`} onClick={() => setChosen(accountKey(account))}>
              <SiteMark title={siteLabel(account)} url={accountPage(account)} icons={icons} />
              {siteLabel(account)}
            </button>
          ))}
        </div>
      )}
      {person.accounts
        .filter((account) => loaded.has(accountKey(account)))
        .map((account) => (
          <iframe
            key={`${accountKey(account)}|${asked[accountKey(account)] ?? 0}`}
            src={accountEmbed(account)}
            hidden={account !== current}
            title={`Latest posts of ${name} on ${ACCOUNT_SITES[account.site]}`}
            referrerpolicy="no-referrer"
            // It can't take the place of the page it is in; its links open in tabs of their own.
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          />
        ))}
      {!embed && (
        <div class="card-note">
          <p>{siteName} doesn’t let other pages show these posts. They open next to Synora instead.</p>
          <button type="button" class="button" onClick={() => open(true)}>
            <Icon name="beside" /> Open posts
          </button>
        </div>
      )}
    </article>
  )
}

function Welcome({ state, show }: { state: State; show: Show }) {
  return (
    <div class="first-run">
      <h3>See everyone in one place</h3>
      <p>Start with a list, or paste a link to a profile on X, Instagram, LinkedIn or Reddit in the box at the top. Each name gets a card: posts on X and Instagram show in it, and those on LinkedIn and Reddit open next to Synora.</p>
      <AccountPacks accounts={state.accounts} show={show} />
      <p class="quiet">X, Instagram and Staying Ahead load inside this page, so they see your visit as they do on their own sites, signed in if you are.</p>
    </div>
  )
}
