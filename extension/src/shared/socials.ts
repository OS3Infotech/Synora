/**
 * Someone's own feeds on the social sites. None of these sites lets another page show a home feed, and
 * reading one with the user's sign-in is against their rules, so Synora opens the real one beside itself.
 */
import type { SocialSite, Workspace } from './types'

export interface Social {
  site: SocialSite
  title: string
  /** The site's own page for signing in; it goes on to the feed when someone is signed in already. */
  signIn: string
  feed: string
}

export const SOCIALS: Social[] = [
  { site: 'x', title: 'X', signIn: 'https://x.com/login', feed: 'https://x.com/home' },
  { site: 'linkedin', title: 'LinkedIn', signIn: 'https://www.linkedin.com/login', feed: 'https://www.linkedin.com/feed/' },
  { site: 'instagram', title: 'Instagram', signIn: 'https://www.instagram.com/accounts/login/', feed: 'https://www.instagram.com/' },
  { site: 'reddit', title: 'Reddit', signIn: 'https://www.reddit.com/login/', feed: 'https://www.reddit.com/' },
]

export const SOCIAL_WORKSPACE_ID = 'social-feeds'

/** The workspace that opens the feeds of these sites together. */
export const socialWorkspace = (sites: SocialSite[]): Workspace => ({
  id: SOCIAL_WORKSPACE_ID,
  name: 'My social feeds',
  layout: 'split',
  sites: SOCIALS.filter(({ site }) => sites.includes(site)).map(({ title, feed }) => ({ title, url: feed })),
})
