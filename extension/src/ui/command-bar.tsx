/** One box for everything: a link to follow or keep, or words to find a site, a workspace or a post by. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { accountEmbed } from '../shared/accounts'
import { classifyLink, followWords, hostLabel, sourceName, type LinkKind } from '../shared/links'
import { isTrending } from '../shared/own-sites'
import { MORE_SITES, SEARCH_ELSEWHERE } from '../shared/sites'
import type { FeedSite, State, StoredPost } from '../shared/types'
import { matchesPost, wordsOf } from './find'
import { followLink, nameOf, showAccount, openSite, saveLink, startWorkspace, WORDS_NOTE, type Here, type Show } from './actions'
import { Icon, plural } from './parts'

interface Option {
  id: string
  title: string
  hint?: string
  run: () => void
}

interface Props {
  state: State
  posts: StoredPost[]
  here: Here
  show: Show
  onFilter: (query: string) => void
}

const LIST_ID = 'command-options'

const FOLLOW_HINTS: Partial<Record<FeedSite, string>> = {
  hackernews: 'Its stories show in your feed, with their points and top comments.',
  telegram: 'Telegram. The posts of a public channel show in your feed.',
}

const followHint = ({ target, siteName }: Extract<LinkKind, { kind: 'feed' }>) =>
  target.site === 'github'
    ? isTrending(target.handle)
      ? 'The repositories that got the most stars show in your feed.'
      : 'Its new versions show in your feed. Test versions are left out, unless there is nothing else.'
    : (FOLLOW_HINTS[target.site] ?? `${siteName}. Its posts show in your feed.`)

export function linkOptions(input: string, here: Here, show: Show): Option[] | undefined {
  const link = classifyLink(input)
  if (!link) return undefined
  const openNow = { id: 'open', title: `Open ${link.kind === 'lookup' ? link.host : link.kind === 'tab' ? link.title : link.label}`, run: () => void openSite(link.url, link.kind === 'lookup' ? link.host : link.kind === 'tab' ? link.title : link.label, here, show) }
  if (link.kind === 'tab') {
    const { account } = link
    return [
      ...(account
        ? [
            {
              id: 'show',
              title: `Show ${link.title} on the overview`,
              hint: !accountEmbed(account) ? `${link.siteName} doesn’t let its posts show here. A card opens them next to Synora.` : `Its latest posts load from ${link.siteName}, next to your other accounts.`,
              run: () => void showAccount(account, show),
            },
          ]
        : []),
      {
        id: 'save',
        title: `Save ${link.title} as a site`,
        hint: account ? 'It opens in one click.' : `${link.siteName} posts can't show in the feed. Synora keeps the link, and it opens in one click.`,
        run: () => void saveLink(link, show),
      },
      openNow,
    ]
  }
  if (link.kind === 'feed') {
    return [
      { id: 'follow', title: `Follow ${link.label}`, hint: `${followHint(link)} Chrome asks you to allow it first.`, run: () => void followLink(link, here, show) },
      openNow,
    ]
  }
  return [
    { id: 'lookup', title: `Look for a feed on ${link.host}`, hint: 'If it has one, its posts show in your feed. Chrome asks you to allow it first.', run: () => void followLink(link, here, show) },
    { id: 'save', title: `Save ${link.host} as a site`, hint: 'It opens in one click.', run: () => void saveLink(link, show) },
    openNow,
  ]
}

export function CommandBar({ state, posts, here, show, onFilter }: Props) {
  const [input, setInput] = useState('')
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLInputElement>(null)

  const options = useMemo<Option[]>(() => {
    const link = linkOptions(input, here, show)
    if (link) return link
    const words = wordsOf(input)
    if (!words.length) return []
    const has = (...texts: (string | undefined)[]) => {
      const text = texts.join(' ').toLowerCase()
      return words.every((word) => text.includes(word))
    }
    const found: Option[] = []
    for (const workspace of state.workspaces) {
      if (has(workspace.name)) {
        found.push({ id: workspace.id, title: `Open ${workspace.name}`, hint: 'Workspace', run: () => void startWorkspace(workspace, here, state.settings.askedTabGroups, show) })
      }
    }
    const known = new Set(state.sites.map((site) => site.url))
    for (const site of [...state.sites, ...MORE_SITES.filter(({ url }) => !known.has(url))]) {
      if (has(site.title)) found.push({ id: site.id, title: `Open ${site.title}`, hint: hostLabel(site.url), run: () => void openSite(site.url, site.title, here, show) })
    }
    const byKey = new Map(state.sources.map((source) => [source.key, sourceName(source, state.status[source.key])]))
    const inFeed = posts.filter((post) => matchesPost(post, byKey.get(post.source), words)).length
    const feed = inFeed ? [{ id: 'feed', title: `Show ${plural(inFeed, 'post')} with “${input.trim()}”`, hint: 'In your feed', run: () => onFilter(input.trim()) }] : []
    const searches: Option[] = SEARCH_ELSEWHERE.map(({ title, template }) => ({
      id: `search-${title}`,
      title: `Search ${title} for “${input.trim()}”`,
      run: () => void openSite(template.replace('%s', encodeURIComponent(input.trim())), title, here, show),
    }))
    const toFollow = followWords(input)
    const follow: Option[] =
      toFollow && !state.sources.some(({ key }) => key === `words:${toFollow.target.handle.toLowerCase()}`)
        ? [{ id: 'follow-words', title: `Follow ${nameOf(toFollow)}`, hint: `News and Bluesky posts with ${words.length > 1 ? 'this phrase' : 'this word'} join your feed. ${WORDS_NOTE}`, run: () => void followLink(toFollow, here, show) }]
        : []
    // After the first search, so that Enter does what it did before there was anything to follow.
    return [...found.slice(0, 5), ...feed, searches[0], ...follow, ...searches.slice(1)]
  }, [input, state, posts, here, show, onFilter])

  useEffect(() => setActive(0), [input])

  const choose = (option: Option | undefined) => {
    if (!option) return
    option.run()
    setInput('')
    setOpen(false)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      if (options.length) setActive((active + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(options[active])
    } else if (event.key === 'Escape') {
      if (input) setInput('')
      else box.current?.blur()
      setOpen(false)
    }
  }

  const shown = open && options.length > 0
  return (
    <div class="command" onFocusOut={(event) => !(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node) && setOpen(false)}>
      <Icon name="search" />
      <input
        ref={box}
        id="command"
        type="text"
        role="combobox"
        aria-label="Paste a link, or type words to search or follow"
        aria-expanded={shown}
        aria-controls={LIST_ID}
        aria-autocomplete="list"
        aria-activedescendant={shown ? `${LIST_ID}-${active}` : undefined}
        placeholder="Paste a link, or type words to search or follow"
        autocomplete="off"
        spellcheck={false}
        value={input}
        onInput={(event) => {
          setInput(event.currentTarget.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      <kbd>/</kbd>
      {shown && (
        <ul id={LIST_ID} role="listbox" class="options">
          {options.map((option, index) => (
            <li
              key={option.id}
              id={`${LIST_ID}-${index}`}
              role="option"
              aria-selected={index === active}
              // Keeps the focus in the box, so the list is still there for the click.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(option)}
            >
              <strong>{option.title}</strong>
              {option.hint && <span>{option.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
