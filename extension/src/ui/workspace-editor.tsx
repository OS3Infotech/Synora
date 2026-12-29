import { useState } from 'preact/hooks'
import { hostLabel, parseLink } from '../shared/links'
import { askPermission } from '../shared/permissions'
import { MORE_SITES } from '../shared/sites'
import { updateState } from '../shared/store'
import { genId, type SiteLink, type Workspace, type WorkspaceLayout } from '../shared/types'
import { Arrangement, Dialog, IconButton, LAYOUT_NAMES, SiteMark, TabsNote } from './parts'
import { usePermission } from './hooks'

const ABOUT: Record<WorkspaceLayout, string> = {
  split: 'Two sites share each tab, using Chrome’s Split View.',
  tiles: 'Each site gets its own small window, all on screen at once.',
  tabs: 'One tab for each site, folded into a named group.',
}

interface Props {
  workspace?: Workspace
  sites: SiteLink[]
  icons: boolean
  onClose: () => void
}

type Pane = Workspace['sites'][number]

export function WorkspaceEditor({ workspace, sites, icons, onClose }: Props) {
  const [name, setName] = useState(workspace?.name ?? '')
  const [layout, setLayout] = useState<WorkspaceLayout>(workspace?.layout ?? 'split')
  const [panes, setPanes] = useState<Pane[]>(workspace?.sites ?? [])
  const [link, setLink] = useState('')
  const [problem, setProblem] = useState<string>()
  const [explaining, setExplaining] = useState(false)
  const seesTabs = usePermission('tabs')

  const add = (added: Pane[]) => {
    setProblem(undefined)
    setPanes((current) => [...current, ...added.filter(({ url }, index) => !current.some((pane) => pane.url === url) && added.findIndex((pane) => pane.url === url) === index)])
  }

  const addLink = () => {
    const url = parseLink(link)
    if (!url) return setProblem('That is not a web address. Paste one like youtube.com.')
    add([{ url, title: hostLabel(url) }])
    setLink('')
  }

  const addOpenTabs = async () => {
    setExplaining(false)
    if (!(await askPermission('tabs'))) return setProblem('Chrome has to let Synora see your open tabs for this. You can add the sites one by one instead.')
    const tabs = await chrome.tabs.query({ currentWindow: true })
    const found = tabs.flatMap((tab) => (/^https?:/.test(tab.url ?? '') ? [{ url: tab.url!, title: tab.title || hostLabel(tab.url!) }] : []))
    if (found.length) add(found)
    else setProblem('There are no sites open in this window.')
  }

  const move = (index: number, by: number) =>
    setPanes((current) => {
      const next = [...current]
      next.splice(index + by, 0, ...next.splice(index, 1))
      return next
    })

  const save = async () => {
    if (!name.trim()) return setProblem('Give it a name.')
    if (!panes.length) return setProblem('Add at least one site.')
    const saved: Workspace = { id: workspace?.id ?? genId(), name: name.trim(), layout, sites: panes }
    await updateState('workspaces', (all) => (all.some(({ id }) => id === saved.id) ? all.map((item) => (item.id === saved.id ? saved : item)) : [...all, saved]))
    onClose()
  }

  const remove = async () => {
    await updateState('workspaces', (all) => all.filter(({ id }) => id !== workspace!.id))
    onClose()
  }

  const known = new Set(sites.map(({ url }) => url))
  const offered = [...sites, ...MORE_SITES.filter(({ url }) => !known.has(url))].filter(({ url }) => !panes.some((pane) => pane.url === url))

  return (
    <Dialog title={workspace ? 'Edit workspace' : 'New workspace'} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <label class="field">
          <span>Name</span>
          <input type="text" value={name} maxLength={60} placeholder="Morning AI" onInput={(event) => setName(event.currentTarget.value)} />
        </label>

        <fieldset class="layouts">
          <legend>How it opens</legend>
          {(Object.keys(LAYOUT_NAMES) as WorkspaceLayout[]).map((value) => (
            <label key={value}>
              <input type="radio" name="layout" checked={layout === value} onChange={() => setLayout(value)} />
              <Arrangement layout={value} sites={panes.length ? panes : sites.slice(0, 4)} icons={icons} />
              <strong>{LAYOUT_NAMES[value]}</strong>
              <span class="quiet">{ABOUT[value]}</span>
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend>Sites, in order</legend>
          {panes.length > 0 && (
            <ol class="panes">
              {panes.map((pane, index) => (
                <li key={pane.url}>
                  <SiteMark {...pane} icons={icons} />
                  <span class="pane-title">{pane.title}</span>
                  {index > 0 && <IconButton icon="up" label={`Move ${pane.title} up`} onClick={() => move(index, -1)} />}
                  {index < panes.length - 1 && <IconButton icon="down" label={`Move ${pane.title} down`} onClick={() => move(index, 1)} />}
                  <IconButton icon="close" label={`Remove ${pane.title}`} onClick={() => setPanes(panes.filter((item) => item !== pane))} />
                </li>
              ))}
            </ol>
          )}
          <div class="row">
            <input
              type="text"
              aria-label="Add a site by its address"
              placeholder="Paste an address"
              value={link}
              onInput={(event) => setLink(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                addLink()
              }}
            />
            <button type="button" class="button" onClick={addLink}>
              Add
            </button>
            <button type="button" class="button" onClick={() => (seesTabs ? void addOpenTabs() : setExplaining(true))}>
              Use my open tabs
            </button>
          </div>
          {explaining && <TabsNote onContinue={() => void addOpenTabs()} onCancel={() => setExplaining(false)} />}
          <div class="chips">
            {offered.map(({ id, title, url }) => (
              <button type="button" class="chip" key={id} onClick={() => add([{ title, url }])}>
                {title}
              </button>
            ))}
          </div>
        </fieldset>

        {problem && <p class="problem" role="alert">{problem}</p>}
        <footer class="dialog-foot">
          {workspace && (
            <button type="button" class="button danger" onClick={() => void remove()}>
              Delete workspace
            </button>
          )}
          <button type="submit" class="button primary">
            Save workspace
          </button>
        </footer>
      </form>
    </Dialog>
  )
}
