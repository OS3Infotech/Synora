/**
 * The logos of other apps that come with Synora, as the company that owns each one published it.
 * Where every file is from, and what its owner allows, is in static/logos/SOURCES.md. An app that is not
 * here has an owner who asks for permission or for terms to be accepted first: it keeps its letter.
 */
import { isTelegramHost } from './own-sites'

export interface Logo {
  name: string
  src: string
  /** A white logo stands on black; the others stand on white, in light and dark alike. */
  onBlack?: true
}

const LOGOS = {
  x: { name: 'X', src: '/logos/x.svg', onBlack: true },
  github: { name: 'GitHub', src: '/logos/github.svg' },
  bluesky: { name: 'Bluesky', src: '/logos/bluesky.svg' },
  mastodon: { name: 'Mastodon', src: '/logos/mastodon.svg' },
  telegram: { name: 'Telegram', src: '/logos/telegram.png' },
  huggingface: { name: 'Hugging Face', src: '/logos/huggingface.svg' },
} satisfies Record<string, Logo>

const HOSTS: Record<string, keyof typeof LOGOS> = {
  'x.com': 'x',
  'twitter.com': 'x',
  'github.com': 'github',
  'bsky.app': 'bluesky',
  'mastodon.social': 'mastodon',
  'joinmastodon.org': 'mastodon',
  'web.telegram.org': 'telegram',
  'telegram.org': 'telegram',
  'huggingface.co': 'huggingface',
}

/** The logo of the app a page is on. `app` says which one where the address can't: Mastodon is on many hosts. */
export function logoOf(url: string, app?: string): Logo | undefined {
  if (app && Object.hasOwn(LOGOS, app)) return LOGOS[app as keyof typeof LOGOS]
  if (!URL.canParse(url)) return undefined
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  const known = Object.hasOwn(HOSTS, host) ? HOSTS[host] : isTelegramHost(host) ? 'telegram' : undefined
  return known && LOGOS[known]
}
