/**
 * Accounts on the big social sites, shown together on the overview.
 *
 * X and Instagram each make a page for showing a profile's latest posts on other sites. Synora shows
 * that page in a frame: it reads nothing from it, and asks nothing with the user's sign-in. LinkedIn and
 * Reddit make no such page (and Reddit ended its feeds in November 2026), so theirs open as they are.
 */
import { getWatchTarget, watchProfileUrl } from '@/lib/watch/target'
import type { Account, AccountSite } from './types'

export const ACCOUNT_SITES: Record<AccountSite, string> = { x: 'X', instagram: 'Instagram', linkedin: 'LinkedIn', reddit: 'Reddit', web: 'Website' }

/** Websites that let another page show them, by their host: the page of each that has its news. */
const WEB_PAGES: Record<string, { name: string; page: string }> = {
  'stayingahead.ai': { name: 'Staying Ahead', page: 'https://stayingahead.ai/daily-ai-updates' },
}

const webPage = (hostname: string) => {
  const host = hostname.replace(/^www\./, '')
  return Object.hasOwn(WEB_PAGES, host) ? WEB_PAGES[host] : undefined
}

const LINKEDIN_PAGE = /^\/(company|showcase|school|in)\/([\w%.-]{1,100})(?:\/|$)/i

/** The account a profile's address is of; undefined for any other page. */
export function accountOf(url: string): Pick<Account, 'site' | 'handle'> | undefined {
  const { hostname, pathname } = new URL(url)
  if (/(?:^|\.)linkedin\.com$/.test(hostname)) {
    const page = pathname.match(LINKEDIN_PAGE)
    return page ? { site: 'linkedin', handle: `${page[1].toLowerCase()}/${page[2].toLowerCase()}` } : undefined
  }
  const web = webPage(hostname)
  if (web) return { site: 'web', handle: web.page }
  const target = getWatchTarget(url)
  return target?.site === 'x' || target?.site === 'instagram' || target?.site === 'reddit' ? { site: target.site, handle: target.handle } : undefined
}

export const accountKey = ({ site, handle }: Pick<Account, 'site' | 'handle'>) => `${site}:${handle.toLowerCase()}`

export const accountName = ({ site, handle, name }: Pick<Account, 'site' | 'handle' | 'name'>) => name || (site === 'web' ? (webPage(new URL(handle).hostname)?.name ?? handle) : site === 'linkedin' ? handle.split('/')[1] : site === 'reddit' ? handle : `@${handle}`)

/** Where its posts are, on the site itself. */
export function accountPage({ site, handle }: Pick<Account, 'site' | 'handle'>): string {
  if (site === 'web') return handle
  if (site === 'x') return `https://x.com/${handle}`
  if (site === 'instagram') return `https://www.instagram.com/${handle}/`
  if (site === 'reddit') return watchProfileUrl({ site, handle })
  return `https://www.linkedin.com/${handle}/${handle.startsWith('in/') ? 'recent-activity/all' : 'posts'}/`
}

/** The page the site makes for showing the account elsewhere. The manifest lets only these hosts be framed. */
export function accountEmbed({ site, handle }: Pick<Account, 'site' | 'handle'>): string | undefined {
  if (site === 'web') return handle
  if (site === 'x') return `https://syndication.twitter.com/srv/timeline-profile/screen-name/${encodeURIComponent(handle)}`
  if (site === 'instagram') return `https://www.instagram.com/${encodeURIComponent(handle)}/embed/`
  return undefined
}

/** The accounts with the new ones after them, each once. `rename` gives those already there the name, group and list of the new. */
export function addAccounts(accounts: Account[], added: Account[], rename = false): Account[] {
  const all = new Map(accounts.map((account) => [accountKey(account), account]))
  for (const account of added) {
    const known = all.get(accountKey(account))
    if (!known) all.set(accountKey(account), account)
    else if (rename) all.set(accountKey(account), { ...account, handle: known.handle })
  }
  return [...all.values()]
}

/** One card of the overview: somebody, with an account or several. */
export interface Person {
  id: string
  name: string
  list?: string
  accounts: Account[]
}

const SITE_ORDER: string[] = ['web', 'x', 'instagram', 'linkedin', 'reddit']

export function peopleOf(accounts: Account[]): Person[] {
  const people = new Map<string, Person>()
  for (const account of accounts) {
    const id = account.group ? `group:${account.group}` : accountKey(account)
    const person = people.get(id)
    if (person) {
      person.accounts.push(account)
      person.list ??= account.list
    } else people.set(id, { id, name: account.group ?? accountName(account), list: account.list, accounts: [account] })
  }
  for (const { accounts } of people.values()) accounts.sort((a, b) => SITE_ORDER.indexOf(a.site) - SITE_ORDER.indexOf(b.site))
  return [...people.values()]
}
