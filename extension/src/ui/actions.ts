/** What the home tab and the side panel both do. */
import { accountName, ACCOUNT_SITES, addAccounts, accountKey } from '../shared/accounts'
import type { LinkKind } from '../shared/links'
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

export const nameOf = (link: LinkKind) => (link.kind === 'lookup' ? link.host : link.kind === 'tab' ? link.title : `${link.label} on ${link.siteName}`)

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
  const saveInstead = { label: 'Save as a site', run: () => void saveLink(link, show) }
  const allowed = await askOrigins(options.origins ?? link.origins)
  if (!allowed) {
    show({
      tone: 'problem',
      text: `Synora can't show posts from ${name} until Chrome lets it read that site.`,
      actions: [{ label: 'Ask again', run: () => void followLink(link, here, show, options) }, saveInstead],
    })
    return
  }
  show({ tone: 'busy', text: `Reading ${name}…` })
  let result
  try {
    result = await ask('follow', { link, name: options.name, topic: options.topic })
  } catch (error) {
    show({ tone: 'problem', text: `Something went wrong while reading ${name}: ${error instanceof Error ? error.message : error}` })
    return
  }
  if (result.ok) {
    show({
      tone: 'good',
      text: result.already ? `You already follow ${name}.` : `Following ${name}. ${result.posts ? `Its latest ${plural(result.posts, 'post')} ${result.posts === 1 ? 'is' : 'are'} in your feed.` : 'It has no posts yet.'}`,
    })
    return
  }
  const { error, origin } = result
  if (error === 'permission' && origin) {
    show({
      tone: 'problem',
      text: `The feed of ${name} is on ${hostOf(origin)}. Chrome has to let Synora read that too.`,
      actions: [{ label: `Allow ${hostOf(origin)}`, run: () => void followLink(link, here, show, { ...options, origins: [...link.origins, origin] }) }, saveInstead],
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
  show({ tone: 'problem', text: texts[error], actions: error === 'unreachable' ? [openIt, saveInstead] : [saveInstead] })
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

