/** The strip on the overview for someone's own feeds: signing in on each site, then opening them. */
import { SOCIALS, SOCIAL_WORKSPACE_ID, socialWorkspace, type Social } from '../shared/socials'
import { askPermission } from '../shared/permissions'
import { updateState } from '../shared/store'
import type { State } from '../shared/types'
import { openSite, startWorkspace, type Here, type Show } from './actions'
import { Icon, SiteMark } from './parts'

export function SocialStrip({ state, here, show }: { state: State; here: Here; show: Show }) {
  const { signedIn, askedTabGroups, siteIcons } = state.settings
  const signIn = async ({ site, title, signIn: url }: Social) => {
    await openSite(url, title, here, show, here.tabId)
    await updateState('settings', (settings) => ({ ...settings, signedIn: [...new Set([...settings.signedIn, site])] }))
  }
  const openAll = async () => {
    const workspace = socialWorkspace(signedIn)
    await updateState('workspaces', (all) => [...all.filter(({ id }) => id !== SOCIAL_WORKSPACE_ID), workspace])
    await startWorkspace(workspace, here, askedTabGroups, show)
  }
  const showIcons = async () => {
    const siteIcons = await askPermission('favicon')
    await updateState('settings', (settings) => ({ ...settings, siteIcons }))
  }
  return (
    <section class="social" aria-labelledby="social-title">
      <header>
        <h2 id="social-title">Your own feeds</h2>
        {signedIn.length > 1 && (
          <button type="button" class="button primary" onClick={() => void openAll()}>
            <Icon name="beside" /> Open all together
          </button>
        )}
      </header>
      <ul>
        {SOCIALS.map((social) => {
          const { site, title, feed } = social
          const known = signedIn.includes(site)
          return (
            <li key={site}>
              <SiteMark title={title} url={feed} icons={siteIcons} big />
              <span class="social-name">
                <strong>{title}</strong>
                {known && (
                  <button type="button" class="link-button" aria-label={`Sign in to ${title} again`} onClick={() => void signIn(social)}>
                    Sign in again
                  </button>
                )}
              </span>
              {known ? (
                <button type="button" class="button" aria-label={`Open my ${title} feed`} onClick={() => void openSite(feed, title, here, show, here.tabId)}>
                  Open feed
                </button>
              ) : (
                <button type="button" class="button primary" aria-label={`Sign in to ${title}`} onClick={() => void signIn(social)}>
                  Sign in
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <p class="quiet">You sign in on each site’s own page, so Synora never sees your password. Your feed opens next to Synora, because these sites don’t let another page show it.</p>
      {!siteIcons && (
        <p class="quiet">
          Some companies ask for permission or for their terms before their logo is used, so their apps have a letter here. Chrome can show the icon it keeps for each site you visit instead.{' '}
          <button type="button" class="link-button" onClick={() => void showIcons()}>
            Show each site’s own icon
          </button>
        </p>
      )}
    </section>
  )
}
