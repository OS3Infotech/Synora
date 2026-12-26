/** The two ways to get to a site in one click: workspaces, and single sites. */
import { useState } from 'preact/hooks'
import { ask } from '../shared/messages'
import { MORE_SITES } from '../shared/sites'
import { STARTER_WORKSPACES } from '../shared/sites'
import { updateState } from '../shared/store'
import { genId, type State, type Workspace } from '../shared/types'
import type { OpenTabs } from '../workspace/session'
import { openSite, saveSite, startWorkspace, type Here, type Show } from './actions'
import { Arrangement, Icon, IconButton, plural, SiteMark } from './parts'
import { WorkspaceEditor } from './workspace-editor'

interface ShelfProps {
  state: State
  openTabs: OpenTabs
  here: Here
  show: Show
}

export function WorkspaceShelf({ state, openTabs, here, show }: ShelfProps) {
  const [editing, setEditing] = useState<Workspace | 'new'>()
  const { workspaces, sites, settings } = state
  const start = (workspace: Workspace) => void startWorkspace(workspace, here, settings.askedTabGroups, show)
  const addStarter = async (starter: (typeof STARTER_WORKSPACES)[number]) => {
    await updateState('workspaces', (all) => [...all, { ...starter, id: genId() }])
  }
  return (
    <section class="shelf" aria-labelledby="workspaces-title">
      <header>
        <h2 id="workspaces-title">Workspaces</h2>
        <button type="button" class="link-button" onClick={() => setEditing('new')}>
          <Icon name="plus" /> New
        </button>
      </header>
      <ul class="workspaces">
        {workspaces.map((workspace) => {
          const running = Boolean(openTabs.workspaces[workspace.id])
          return (
            <li class="workspace" key={workspace.id} data-running={running || undefined}>
              <button type="button" class="workspace-open" onClick={() => start(workspace)}>
                <Arrangement layout={workspace.layout} sites={workspace.sites} icons={settings.siteIcons} />
                <strong>{workspace.name}</strong>
                <span class="quiet">{running ? 'Open. Go to it' : `Opens ${plural(workspace.sites.length, 'site')}`}</span>
              </button>
              <span class="workspace-tools">
                <IconButton icon="edit" label={`Edit ${workspace.name}`} onClick={() => setEditing(workspace)} />
                {running && <IconButton icon="close" label={`Close the tabs of ${workspace.name}`} onClick={() => void ask('closeWorkspace', { id: workspace.id })} />}
              </span>
            </li>
          )
        })}
        {!workspaces.length &&
          STARTER_WORKSPACES.map((starter) => (
            <li class="workspace" data-starter key={starter.name}>
              <button type="button" class="workspace-open" onClick={() => void addStarter(starter)}>
                <Arrangement layout={starter.layout} sites={starter.sites} icons={settings.siteIcons} />
                <strong>{starter.name}</strong>
                <span class="quiet">{starter.sites.map(({ title }) => title).join(', ')}</span>
                <span class="add">Add this workspace</span>
              </button>
            </li>
          ))}
      </ul>
      {editing && <WorkspaceEditor workspace={editing === 'new' ? undefined : editing} sites={sites} icons={settings.siteIcons} onClose={() => setEditing(undefined)} />}
    </section>
  )
}

interface SiteShelfProps extends ShelfProps {
  /** The tab a site can be opened next to; not given where there is none. */
  besideTabId?: () => Promise<number | undefined>
  besideLabel: string
}

export function SiteShelf({ state, openTabs, here, show, besideTabId, besideLabel }: SiteShelfProps) {
  const [editing, setEditing] = useState(false)
  const { sites, settings } = state
  const open = new Set([...Object.keys(openTabs.sites), ...Object.values(openTabs.workspaces).flatMap(({ tabs }) => tabs.map(({ url }) => url))])
  const known = new Set(sites.map(({ url }) => url))
  return (
    <section class="shelf" aria-labelledby="sites-title">
      <header>
        <h2 id="sites-title">Sites</h2>
        <button type="button" class="link-button" aria-pressed={editing} onClick={() => setEditing(!editing)}>
          {editing ? 'Done' : 'Edit'}
        </button>
      </header>
      <ul class="sites">
        {sites.map((site) => (
          <li key={site.id} data-open={open.has(site.url) || undefined}>
            <button type="button" class="site" title={open.has(site.url) ? `${site.title} is open. Go to it` : `Open ${site.title}`} disabled={editing} onClick={() => void openSite(site.url, site.title, here, show)}>
              <SiteMark {...site} icons={settings.siteIcons} />
              <span>{site.title}</span>
            </button>
            {editing ? (
              <IconButton icon="close" label={`Remove ${site.title}`} onClick={() => void updateState('sites', (all) => all.filter(({ id }) => id !== site.id))} />
            ) : (
              besideTabId && (
                <IconButton
                  icon="beside"
                  label={`Open ${site.title} ${besideLabel}`}
                  onClick={async () => {
                    const tabId = await besideTabId()
                    void openSite(site.url, site.title, here, show, tabId)
                  }}
                />
              )
            )}
          </li>
        ))}
      </ul>
      {editing && (
        <div class="chips" aria-label="More sites">
          {MORE_SITES.filter(({ url }) => !known.has(url)).map(({ id, title, url }) => (
            <button type="button" class="chip" key={id} onClick={() => void saveSite(title, url)}>
              <Icon name="plus" /> {title}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
