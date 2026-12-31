/** What the home tab and the side panel both do. */
import { accountName, ACCOUNT_SITES, addAccounts, accountKey } from '../shared/accounts'
import { followWords, type LinkKind } from '../shared/links'
import { ask } from '../shared/messages'
import { askOrigins, askPermission } from '../shared/permissions'
import { readState, updateState } from '../shared/store'
import { genId, type Account, type SourceError, type Workspace } from '../shared/types'
import { plural, screenArea, type NoticeContent } from './parts'

export type Followable = Extract<LinkKind, { kind: 'feed' | 'lookup' }>
export type Show = (notice: NoticeContent | undefined) => void

export interface Here {
  windowId: number
  /** The home tab itself; not known in the side panel, which is in no tab. */
  tabId?: number
}

const isWords = (link: LinkKind) => link.kind === 'feed' && link.target.site === 'words'

export function nameOf(link: LinkKind): string {
  if (link.kind === 'lookup') return link.host
  if (link.kind === 'tab') return link.title
  // The name of these says where they are from.
  return ['words', 'hackernews', 'github'].includes(link.target.site) ? link.label : `${link.label} on ${link.siteName}`
}

/** Said wherever words can be followed, before they are. */
export const WORDS_NOTE = 'Synora sends the words to Google News and Bluesky each time it checks, without your name or your cookies.'

export async function saveSite(title: string, url: string): Promise<boolean> {
  let added = false
  await updateState('sites', (sites) => {
    if (sites.some((site) => site.url === url)) return sites
    added = true
    return [...sites, { id: genId(), title, url }]
  })
  return added
}

export async function saveLink(link: LinkKind, show: Show) {
  const title = link.kind === 'lookup' ? link.host : link.kind === 'tab' ? link.title : link.label
  const added = await saveSite(title, link.url)
  show({ tone: 'good', text: added ? `Saved ${title}. It opens in one click from Sites.` : `${title} is already in Sites.` })
}

export async function showAccount(account: Pick<Account, 'site' | 'handle'>, show: Show) {
  const whose = `${accountName(account)} on ${ACCOUNT_SITES[account.site]}`
  const already = (await readState()).accounts.some((item) => accountKey(item) === accountKey(account))
  await updateState('accounts', (accounts) => addAccounts(accounts, [account]))
  show({ tone: 'good', text: already ? `${whose} is already on the overview.` : `${whose} is on the overview.` })
}

export const PROBLEMS: Record<SourceError, string> = {
  permission: 'Chrome has to let Synora read it first.',
  unreachable: 'It may be down, or it may have moved to another address.',
  'rate-limited': 'The site asked Synora to slow down. It will try again in an hour.',
  'not-found': 'There is nothing at that address any more.',
  'no-feed': 'The page has no feed Synora can read.',
  failed: 'The site gave an answer Synora could not read.',
}

const hostOf = (origin: string) => new URL(origin.replace(/\*$/, '')).hostname

/** Follows a link. Call it from a click or a key press, so that Chrome can ask for access. */
export async function followLink(link: Followable, here: Here, show: Show, options: { name?: string; topic?: string; origins?: string[] } = {}): Promise<void> {
  const name = nameOf(link)
  // A search is no site to keep.
  const orSave = isWords(link) ? [] : [{ label: 'Save as a site', run: () => void saveLink(link, show) }]
  const allowed = await askOrigins(options.origins ?? link.origins)
  if (!allowed) {
    show({
      tone: 'problem',
      text: isWords(link) ? `Synora can't follow ${name} until Chrome lets it read Google News and Bluesky.` : `Synora can't show posts from ${name} until Chrome lets it read that site.`,
      actions: [{ label: 'Ask again', run: () => void followLink(link, here, show, options) }, ...orSave],
    })
    return
  }
  show({ tone: 'busy', text: isWords(link) ? `Looking for ${name} in the news and on Bluesky…` : `Reading ${name}…` })
  let result
  try {
    result = await ask('follow', { link, name: options.name, topic: options.topic })
  } catch (error) {
    show({ tone: 'problem', text: `Something went wrong while reading ${name}: ${error instanceof Error ? error.message : error}` })
    return
  }
  if (result.ok) {
    const none = isWords(link) ? 'Nothing has these words this week, so its posts will show here when something does.' : 'It has no posts yet.'
    const missed = result.missed?.length ? ` ${result.missed.join(' and ')} did not answer this time.` : ''
    show({
      tone: 'good',
      text: result.already ? `You already follow ${name}.` : `Following ${name}. ${result.posts ? `Its latest ${plural(result.posts, 'post')} ${result.posts === 1 ? 'is' : 'are'} in your feed.` : none}${missed}`,
    })
    return
  }
  const { error, origin } = result
  if (error === 'permission' && origin) {
    show({
      tone: 'problem',
      text: `The feed of ${name} is on ${hostOf(origin)}. Chrome has to let Synora read that too.`,
      actions: [{ label: `Allow ${hostOf(origin)}`, run: () => void followLink(link, here, show, { ...options, origins: [...link.origins, origin] }) }, ...orSave],
    })
    return
  }
  const openIt = { label: 'Open the page', run: () => void ask('openSite', { url: link.url, windowId: here.windowId }) }
  const texts: Record<SourceError, string> = {
    permission: `Chrome did not let Synora read ${name}.`,
    unreachable: `Synora couldn't reach ${name}. It may be down, or it may have moved. Open it, then paste the address it ends on.`,
    'rate-limited': `${name} asked Synora to slow down. Try again in a while.`,
    'not-found': `There is no profile or feed at that address.`,
    'no-feed': `${name} has no feed, so its posts can't show here. You can keep it as a site that opens in one click.`,
    failed: `${name} gave an answer Synora could not read.`,
  }
  if (isWords(link)) {
    show({ tone: 'problem', text: `Neither Google News nor Bluesky answered, so Synora can't follow ${name} yet. Try again in a while.`, actions: [{ label: 'Try again', run: () => void followLink(link, here, show, options) }] })
    return
  }
  if (link.kind === 'feed' && link.target.site === 'telegram' && error === 'no-feed') {
    show({ tone: 'problem', text: `${link.label} shows no posts on the web. Only public Telegram channels do, not people, groups or private channels.`, actions: orSave })
    return
  }
  show({ tone: 'problem', text: texts[error], actions: error === 'unreachable' ? [openIt, ...orSave] : orSave })
}

/** Follows a word or phrase. Call it from a click or a key press too. */
export async function followTheWords(input: string, here: Here, show: Show): Promise<void> {
  const link = followWords(input)
  if (link) await followLink(link, here, show)
  else show({ tone: 'problem', text: 'Type a word or a phrase to follow first.' })
}

/** Opens a workspace; the first time, asks whether its tab group may be named and folded. */
export async function startWorkspace(workspace: Workspace, here: Here, askedTabGroups: boolean, show: Show): Promise<void> {
  if (workspace.layout !== 'tiles' && !askedTabGroups) {
    await askPermission('tabGroups')
    await updateState('settings', (settings) => ({ ...settings, askedTabGroups: true }))
  }
  show({ tone: 'busy', text: `Opening ${workspace.name}…` })
  try {
    const opened = await ask('openWorkspace', { id: workspace.id, windowId: here.windowId, area: screenArea() })
    show(
      opened.fallback
        ? {
            tone: 'good',
            text: `${workspace.name} opened as ${opened.as === 'tiles' ? 'tiled windows' : 'a tab group'}. Opening sites side by side in one tab needs Chrome 155 or newer.`,
          }
        : undefined,
    )
  } catch (error) {
    show({ tone: 'problem', text: `${workspace.name} did not open: ${error instanceof Error ? error.message : error}` })
  }
}

export async function openSite(url: string, title: string, here: Here, show: Show, besideTabId?: number): Promise<void> {
  try {
    const as = await ask('openSite', { url, windowId: here.windowId, besideTabId })
    if (besideTabId !== undefined && as !== 'beside') {
      show({ tone: 'good', text: `${title} opened in its own tab. Chrome shows two sites side by side at most, from version 155 on.` })
    }
  } catch (error) {
    show({ tone: 'problem', text: `${title} did not open: ${error instanceof Error ? error.message : error}` })
  }
}

