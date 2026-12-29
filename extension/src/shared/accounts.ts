/**
 * Accounts on the big social sites, shown together on the overview.
 *
 * X and Instagram each make a page for showing a profile's latest posts on other sites. Synora shows
 * that page in a frame: it reads nothing from it, and asks nothing with the user's sign-in. LinkedIn
 * makes no such page for a company, so a LinkedIn account is a card that opens the real one.
 */
import { getWatchTarget } from '@/lib/watch/target'
import type { Account, AccountSite } from './types'

export const ACCOUNT_SITES: Record<AccountSite, string> = { x: 'X', instagram: 'Instagram', linkedin: 'LinkedIn' }

const LINKEDIN_PAGE = /^\/(company|showcase|school)\/([\w%.-]{1,100})(?:\/|$)/i

/** The account a profile's address is of; undefined for any other page. */
export function accountOf(url: string): Pick<Account, 'site' | 'handle'> | undefined {
  const { hostname, pathname } = new URL(url)
  if (/(?:^|\.)linkedin\.com$/.test(hostname)) {
    const page = pathname.match(LINKEDIN_PAGE)
    return page ? { site: 'linkedin', handle: `${page[1].toLowerCase()}/${page[2].toLowerCase()}` } : undefined
  }
  const target = getWatchTarget(url)
  return target?.site === 'x' || target?.site === 'instagram' ? { site: target.site, handle: target.handle } : undefined
}

export const accountKey = ({ site, handle }: Pick<Account, 'site' | 'handle'>) => `${site}:${handle.toLowerCase()}`

export const accountName = ({ site, handle, name }: Pick<Account, 'site' | 'handle' | 'name'>) => name || (site === 'linkedin' ? handle.split('/')[1] : `@${handle}`)

/** Where its posts are, on the site itself. */
export function accountPage({ site, handle }: Pick<Account, 'site' | 'handle'>): string {
  if (site === 'x') return `https://x.com/${handle}`
  if (site === 'instagram') return `https://www.instagram.com/${handle}/`
  return `https://www.linkedin.com/${handle}/posts/`
}

/** The page the site makes for showing the account elsewhere. The manifest lets only these two hosts be framed. */
export function accountEmbed({ site, handle }: Pick<Account, 'site' | 'handle'>): string | undefined {
  if (site === 'x') return `https://syndication.twitter.com/srv/timeline-profile/screen-name/${encodeURIComponent(handle)}`
  if (site === 'instagram') return `https://www.instagram.com/${encodeURIComponent(handle)}/embed/`
  return undefined
}

export const addAccounts = (accounts: Account[], added: Account[]) => {
  const known = new Set(accounts.map(accountKey))
  return [...accounts, ...added.filter((account) => !known.has(accountKey(account)) && known.add(accountKey(account)))]
}

const from = (group: string, name: string, site: AccountSite, handle: string): Account => ({ site, handle, name, group })

/** Accounts to start with. Each was looked up in December 2026. */
export const AI_ACCOUNTS: Account[] = [
  from('OpenAI', 'OpenAI', 'x', 'OpenAI'),
  from('OpenAI', 'OpenAI', 'instagram', 'openai'),
  from('Anthropic', 'Anthropic', 'x', 'AnthropicAI'),
  from('Anthropic', 'Anthropic', 'instagram', 'anthropicai'),
  from('Anthropic', 'Claude', 'instagram', 'claudeai'),
  from('Google DeepMind', 'Google DeepMind', 'x', 'GoogleDeepMind'),
  from('Google DeepMind', 'Google DeepMind', 'instagram', 'googledeepmind'),
  from('OpenAI', 'OpenAI', 'linkedin', 'company/openai'),
  from('Anthropic', 'Anthropic', 'linkedin', 'company/anthropicresearch'),
  from('Google DeepMind', 'Google DeepMind', 'linkedin', 'company/googledeepmind'),
]
