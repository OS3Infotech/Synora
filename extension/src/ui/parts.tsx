import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { hostLabel } from '../shared/links'
import { logoOf } from '../shared/logos'
import type { Area, WorkspaceLayout } from '../shared/types'

const PATHS = {
  home: 'M3 11 12 4l9 7M6 9.5V20h12V9.5',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 21 21',
  refresh: 'M20 11a8 8 0 1 0-2.3 6M20 5v6h-6',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  bookmark: 'M7 4h10v16l-5-4-5 4V4Z',
  beside: 'M4 5h16v14H4zM12 5v14',
  external: 'M14 5h5v5M19 5l-8 8M10 6H5v13h13v-5',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  edit: 'M5 19l1-4L16.5 4.5l3 3L9 18l-4 1Z',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  warn: 'M12 4 3 20h18L12 4ZM12 10v4M12 17v.5',
  check: 'M5 13l4 4L19 7',
  overview: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  feed: 'M4 6h16M4 12h16M4 18h10',
  unread: 'M4 6h16v12H4zM4 7l8 6 8-6',
  discover: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM15.5 8.5l-2 5-5 2 2-5 5-2Z',
  sites: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
} as const

export type IconName = keyof typeof PATHS

export const Icon = ({ name }: { name: IconName }) => (
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
)

export const IconButton = ({ icon, label, onClick, pressed }: { icon: keyof typeof PATHS; label: string; onClick: (event: MouseEvent) => void; pressed?: boolean }) => (
  <button type="button" class="icon-button" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick}>
    <Icon name={icon} />
  </button>
)

/** Eight quiet tints, so that sites next to each other can be told apart before they are read. */
const tint = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7) % 8

interface SiteMarkProps {
  title: string
  url: string
  icons: boolean
  /** Which app it is on, where the address does not tell. */
  app?: string
  big?: boolean
}

/** An app's own logo where it comes with Synora, a site's own icon where Chrome may give it, or its first letter. */
export function SiteMark({ title, url, icons, app, big }: SiteMarkProps) {
  const logo = logoOf(url, app)
  if (logo) {
    // Next to the app's name it would only be read out twice.
    const alt = title.toLowerCase().includes(logo.name.toLowerCase()) ? '' : logo.name
    return (
      <span class="mark app" data-big={big} data-black={logo.onBlack}>
        <img src={logo.src} alt={alt} />
      </span>
    )
  }
  const host = hostLabel(url)
  if (icons) {
    const src = `/_favicon/?pageUrl=${encodeURIComponent(url)}&size=${big ? 64 : 32}`
    return <img class="mark" data-big={big} src={src} alt="" />
  }
  return (
    <span class="mark" data-big={big} data-tint={tint(host)} aria-hidden="true">
      {title.replace(/^[@#]/, '').charAt(0).toUpperCase() || '•'}
    </span>
  )
}

export const LAYOUT_NAMES: Record<WorkspaceLayout, string> = { split: 'Side by side', tiles: 'Tiled windows', tabs: 'Tabs in a group' }

/** A workspace drawn as it will open: what is next to what. */
export function Arrangement({ layout, sites, icons }: { layout: WorkspaceLayout; sites: { title: string; url: string }[]; icons: boolean }) {
  const shown = sites.slice(0, 6)
  const mark = (site: { title: string; url: string }) => (
    <span class="pane" key={site.url}>
      <SiteMark {...site} icons={icons} />
    </span>
  )
  const pairs = shown.flatMap((_, index) => (index % 2 ? [] : [shown.slice(index, index + 2)]))
  return (
    <span class="arrangement" data-layout={layout} data-count={shown.length} aria-hidden="true">
      {layout === 'split'
        ? pairs.map((pair) => (
            <span class="pair" key={pair[0].url}>
              {pair.map(mark)}
            </span>
          ))
        : shown.map(mark)}
    </span>
  )
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog ref={dialog} aria-label={title} onClose={onClose}>
      <header class="dialog-head">
        <h2>{title}</h2>
        <IconButton icon="close" label="Close" onClick={() => dialog.current?.close()} />
      </header>
      {children}
    </dialog>
  )
}

export interface NoticeAction {
  label: string
  run: () => void
}

export interface NoticeContent {
  tone: 'busy' | 'good' | 'problem'
  text: string
  actions?: NoticeAction[]
}

export const Notice = ({ tone, text, actions, onClose }: NoticeContent & { onClose?: () => void }) => (
  <div class="notice" data-tone={tone} role={tone === 'problem' ? 'alert' : 'status'}>
    <p>{text}</p>
    {actions?.map(({ label, run }) => (
      <button type="button" class="button" key={label} onClick={run}>
        {label}
      </button>
    ))}
    {onClose && tone !== 'busy' && <IconButton icon="close" label="Dismiss" onClick={onClose} />}
  </div>
)

/** What Synora keeps and what it contacts: the first screen and the settings say the same. */
export const DataNote = () => (
  <>
    What you add is kept in this browser. Synora contacts the sites you follow to get posts and pictures, and has no server of its own. Words you follow are sent to Google News and Bluesky. X, Instagram and Staying Ahead cards on the overview load from those sites, which see your visit.{' '}
    <a href="https://github.com/OS3Infotech/Synora/blob/main/extension/PRIVACY.md" target="_blank" rel="noreferrer">
      Privacy policy
    </a>
  </>
)

/** Says why Synora has to see the open tabs, before Chrome asks for it. Continue is the click Chrome wants for its question. */
export const TabsNote = ({ onContinue, onCancel }: { onContinue: () => void; onCancel: () => void }) => (
  <div class="tabs-note" role="group" aria-label="Seeing your open tabs">
    <p>To do this, Synora needs to see the titles and addresses of your open tabs. They stay on this computer, and Synora keeps only the ones you save. Chrome asks you next.</p>
    <div class="row">
      <button type="button" class="button primary" onClick={onContinue}>
        Continue
      </button>
      <button type="button" class="button" onClick={onCancel}>
        Not now
      </button>
    </div>
  </div>
)

/** The part of this screen that windows can be put in. */
export const screenArea = (): Area => {
  const { availLeft = 0, availTop = 0, availWidth, availHeight } = window.screen as Screen & { availLeft?: number; availTop?: number }
  return { left: availLeft, top: availTop, width: availWidth, height: availHeight }
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`
