import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { splitInterval, WATCH_INTERVAL_OPTIONS } from '@/lib/watch/schedule'
import { makeBackup, mergeImport, readBackup } from '../shared/backup'
import { ANY_SITE, askOrigins, askPermission } from '../shared/permissions'
import { readState, updateState } from '../shared/store'
import type { Accent, Look, OpenPosts, Settings as SettingsState, State } from '../shared/types'
import { DataNote, Dialog, plural } from './parts'
import { usePermission } from './hooks'
import { PopularitySettings, TopicLimits } from './less-noise'
import { ACCENTS, LOOKS } from './look'

const intervalLabel = (minutes: number) => {
  const { unit, count } = splitInterval(minutes)
  return `Every ${count === 1 ? unit.slice(0, -1) : `${count} ${unit}`}`
}

const OPEN_POSTS: Record<OpenPosts, string> = {
  beside: 'Beside the feed',
  'reading-tab': 'In one reading tab',
  'new-tab': 'In a new tab each time',
}

const Toggle = ({ checked, onChange, title, children }: { checked: boolean; onChange: (checked: boolean) => void; title: string; children?: ComponentChildren }) => (
  <label class="toggle">
    <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.currentTarget.checked)} />
    <span>
      <strong>{title}</strong>
      {children && <span class="quiet">{children}</span>}
    </span>
  </label>
)

export function Settings({ state, onClose }: { state: State; onClose: () => void }) {
  const { settings } = state
  const [message, setMessage] = useState<string>()
  const namesGroups = usePermission('tabGroups')
  const seesTabs = usePermission('tabs')
  const [anySite, setAnySite] = useState<boolean>()
  if (anySite === undefined) void chrome.permissions.contains({ origins: [ANY_SITE] }).then(setAnySite)

  const set = (patch: Partial<SettingsState>) => updateState('settings', (current) => ({ ...current, ...patch }))

  /** Turns on what needs a permission only once Chrome has it. */
  const setWithPermission = async (key: 'notify' | 'siteIcons', on: boolean, permission: 'notifications' | 'favicon') => {
    await set({ [key]: on && (await askPermission(permission)) })
  }
  const setPermission = async (on: boolean, permission: 'tabs' | 'tabGroups') => {
    if (on) await askPermission(permission)
    else await chrome.permissions.remove({ permissions: [permission] })
  }

  const bringIn = async (file: File | undefined) => {
    if (!file) return
    try {
      const imported = readBackup(await file.text())
      const before = await readState()
      const after = mergeImport(before, imported)
      await updateState('sources', (sources) => mergeImport({ ...before, sources }, imported).sources)
      await updateState('accounts', (accounts) => mergeImport({ ...before, accounts }, imported).accounts)
      await updateState('sites', (sites) => mergeImport({ ...before, sites }, imported).sites)
      await updateState('workspaces', (workspaces) => mergeImport({ ...before, workspaces }, imported).workspaces)
      const added = {
        sources: after.sources.length - before.sources.length,
        accounts: after.accounts.length - before.accounts.length,
        sites: after.sites.length - before.sites.length,
        workspaces: after.workspaces.length - before.workspaces.length,
      }
      setMessage(
        `Added ${plural(added.sources, 'feed source')}, ${plural(added.accounts, 'account')}, ${plural(added.sites, 'site')} and ${plural(added.workspaces, 'workspace')}.` +
          (added.sources ? ' Allow the new sources from the bar above your feed to start reading them.' : '') +
          (imported.skipped ? ` ${plural(imported.skipped, 'entry was', 'entries were')} left out, because Synora could not read ${imported.skipped === 1 ? 'it' : 'them'}.` : ''),
      )
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'This file could not be read.')
    }
  }

  const sendOut = async () => {
    const url = URL.createObjectURL(new Blob([makeBackup(await readState())], { type: 'application/json' }))
    const link = Object.assign(document.createElement('a'), { href: url, download: `synora-${new Date().toISOString().slice(0, 10)}.json` })
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  return (
    <Dialog title="Settings" onClose={onClose}>
      <section>
        <h3>Look</h3>
        <label class="field">
          <span>Light or dark</span>
          <select value={settings.look} onChange={(event) => void set({ look: event.currentTarget.value as Look })}>
            {Object.entries(LOOKS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <fieldset class="accents">
          <legend>Colour</legend>
          {Object.entries(ACCENTS).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="accent" value={value} checked={settings.accent === value} onChange={() => void set({ accent: value as Accent })} />
              <span class="swatch" data-accent={value} aria-hidden="true" />
              {label}
            </label>
          ))}
        </fieldset>
      </section>

      <section>
        <h3>Feed</h3>
        <Toggle checked={settings.background} onChange={(background) => void set({ background })} title="Check for new posts in the background">
          Runs while Chrome is open.
        </Toggle>
        <label class="field">
          <span>How often to check</span>
          <select value={settings.checkIntervalMinutes} onChange={(event) => void set({ checkIntervalMinutes: Number(event.currentTarget.value) })}>
            {WATCH_INTERVAL_OPTIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {intervalLabel(minutes)}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          <span>Open posts</span>
          <select value={settings.openPosts} onChange={(event) => void set({ openPosts: event.currentTarget.value as OpenPosts })}>
            {Object.entries(OPEN_POSTS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <p class="quiet">Beside the feed needs Chrome 155 or newer. Older versions use one reading tab.</p>
        <Toggle checked={settings.notify} onChange={(on) => void setWithPermission('notify', on, 'notifications')} title="Notify me of new posts">
          One notification for each check that finds something.
        </Toggle>
      </section>

      <PopularitySettings state={state} />

      <section>
        <h3>Daily digest</h3>
        <Toggle checked={settings.digest} onChange={(digest) => void set({ digest })} title="Show the daily digest above the feed">
          Up to 10 posts since yesterday. Stories that several of your sources have come first, then the newest from each source.
        </Toggle>
        {settings.digest && <TopicLimits state={state} />}
      </section>

      <section>
        <h3>What Chrome lets Synora do</h3>
        <Toggle checked={namesGroups} onChange={(on) => void setPermission(on, 'tabGroups')} title="Name and fold workspace tab groups">
          Opening one workspace folds the others away.
        </Toggle>
        <Toggle checked={seesTabs} onChange={(on) => void setPermission(on, 'tabs')} title="See my open tabs">
          Shows all of them in the side panel, and saves them as a workspace. Synora sends them nowhere.
        </Toggle>
        <Toggle checked={settings.siteIcons} onChange={(on) => void setWithPermission('siteIcons', on, 'favicon')} title="Show each site’s own icon">
          The icon Chrome has for a site, where Synora does not have the app’s logo.
        </Toggle>
        <Toggle
          checked={Boolean(anySite)}
          onChange={async (on) => {
            if (on) await askOrigins([ANY_SITE])
            else await chrome.permissions.remove({ origins: [ANY_SITE] })
            setAnySite(undefined)
          }}
          title="Read feeds on any site without asking each time"
        >
          Leave this off to allow each source on its own. Synora only reads the sources you follow.
        </Toggle>
      </section>

      <section>
        <h3>Move your things</h3>
        <p class="quiet">Bring in a settings backup from the Synora desktop app, an OPML file from a feed reader, or a file saved here.</p>
        <div class="row">
          <label class="button">
            Import a file
            <input type="file" class="visually-hidden" accept=".json,.opml,.xml,application/json,text/xml" onChange={(event) => void bringIn(event.currentTarget.files?.[0])} />
          </label>
          <button type="button" class="button" onClick={() => void sendOut()}>
            Save a backup
          </button>
        </div>
        {message && <p role="status">{message}</p>}
      </section>

      <section class="quiet">
        <h3>About</h3>
        <p>
          <DataNote />
        </p>
        <p>
          Synora {chrome.runtime.getManifest().version}, © 2026 OS3 Infotech. Built on Nora by nonbili. Free software under the{' '}
          <a href="/LICENSE.txt" target="_blank">
            GNU AGPL 3.0
          </a>
          , with no warranty, and uses Preact (MIT). The{' '}
          <a href="https://github.com/OS3Infotech/Synora" target="_blank" rel="noreferrer">
            source code
          </a>{' '}
          is on GitHub.
        </p>
        <p>The names and logos of other apps belong to their owners. They show where a post or an account is from. None of these companies made, backs or checked Synora.</p>
      </section>
    </Dialog>
  )
}
