/** Everything there is to add in one click: topics for the feed, and people and companies for the overview. */
import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { accountKey, peopleOf } from '../shared/accounts'
import { addPack, AI_ACCOUNTS, AI_PACKS, packAccounts } from '../shared/ai-list'
import { classifyLink, makeSource, sourceOrigins, withTwins } from '../shared/links'
import { ask } from '../shared/messages'
import { askOrigins, releaseOrigins } from '../shared/permissions'
import { MORE_SOURCES, STARTER_PACKS, type StarterPack } from '../shared/sites'
import { readState, updateState } from '../shared/store'
import type { Account, Source, State } from '../shared/types'
import { followTheWords, WORDS_NOTE, type Here, type Show } from './actions'
import { DataNote, Icon, plural } from './parts'

interface PackProps {
  title: string
  about: string
  /** What a click does, or that it is done. */
  action: string
  done: boolean
  undo: string
  onAdd: () => void
  onUndo: () => void
}

function Pack({ title, about, action, done, undo, onAdd, onUndo }: PackProps) {
  const words = (
    <>
      <strong>{title}</strong>
      <span class="quiet">{about}</span>
    </>
  )
  if (!done) {
    return (
      <button type="button" class="pack" onClick={onAdd}>
        {words}
        <span class="add">
          <Icon name="plus" /> {action}
        </span>
      </button>
    )
  }
  return (
    <div class="pack" data-done>
      {words}
      <span class="add">
        <Icon name="check" /> {action}
        <button type="button" class="link-button" aria-label={`${undo} ${title}`} onClick={onUndo}>
          {undo}
        </button>
      </span>
    </div>
  )
}

const packSources = (pack: StarterPack): Source[] =>
  pack.links.flatMap(({ name, url }) => {
    const link = classifyLink(url)
    return link?.kind === 'feed' ? [makeSource(link.target, { name, topic: pack.topic })] : []
  })

const packName = ({ title, topic }: StarterPack) => title ?? topic

export function TopicPacks({ state, show, packs = STARTER_PACKS }: { state: State; show: Show; packs?: StarterPack[] }) {
  const followed = new Set(state.sources.map(({ key }) => key))
  const follow = async (pack: StarterPack) => {
    const added = packSources(pack)
    if (!(await askOrigins(withTwins(added.flatMap(sourceOrigins))))) {
      show({ tone: 'problem', text: 'Chrome has to let Synora read these sites before their posts can show.', actions: [{ label: 'Ask again', run: () => void follow(pack) }] })
      return
    }
    show({ tone: 'busy', text: pack.title ? `Reading ${pack.title}…` : `Reading ${plural(added.length, 'source')} on ${pack.topic}…` })
    // They are followed first and read together, so one that does not answer keeps none of the others waiting.
    await updateState('sources', (sources) => [...sources, ...added.filter(({ key }) => !sources.some((item) => item.key === key))])
    try {
      await ask('check', { keys: added.map(({ key }) => key) })
      show({ tone: 'good', text: pack.title ? `Following ${pack.title}.` : `Following ${plural(added.length, 'source')} on ${pack.topic}.` })
    } catch {
      show({ tone: 'problem', text: 'The sources were added, but the first check did not finish. Use Check now to try again.' })
    }
  }
  const stop = async (pack: StarterPack) => {
    const gone = packSources(pack)
    for (const { key } of gone) await ask('unfollow', { key })
    await releaseOrigins(withTwins(gone.flatMap(sourceOrigins)), withTwins((await readState()).sources.flatMap(sourceOrigins)))
    show({ tone: 'good', text: pack.title ? `You no longer follow ${pack.title}.` : `You no longer follow the sources on ${pack.topic}.` })
  }
  return (
    <ul class="packs">
      {packs.map((pack) => {
        const left = packSources(pack).filter(({ key }) => !followed.has(key)).length
        return (
          <li key={packName(pack)}>
            <Pack
              title={packName(pack)}
              about={pack.about ?? pack.links.map(({ name }) => name).join(', ')}
              done={!left}
              action={left ? `Follow ${left < pack.links.length ? `${left} more` : plural(left, 'source')}` : 'Following'}
              undo="Stop following"
              onAdd={() => void follow(pack)}
              onUndo={() => void stop(pack)}
            />
          </li>
        )
      })}
    </ul>
  )
}

const LISTS = [
  { title: 'Everyone on AI', about: 'All the lists below', accounts: AI_ACCOUNTS },
  ...AI_PACKS.map((pack) => {
    const more = pack.names.length - 3
    const first = pack.names.slice(0, 3).map(([name]) => name)
    return { title: pack.list, about: more > 0 ? `${first.join(', ')} and ${more} more` : first.join(', '), accounts: packAccounts(pack) }
  }),
]

export function AccountPacks({ accounts, show }: { accounts: Account[]; show: Show }) {
  const listed = new Set(accounts.filter(({ list }) => list).map(accountKey))
  return (
    <ul class="packs">
      {LISTS.map((pack) => {
        const names = peopleOf(pack.accounts).length
        return (
          <li key={pack.title}>
            <Pack
              title={pack.title}
              about={pack.about}
              done={pack.accounts.every((account) => listed.has(accountKey(account)))}
              action={pack.accounts.every((account) => listed.has(accountKey(account))) ? 'Added' : `Add ${plural(names, 'name')}`}
              undo="Remove"
              onAdd={() => {
                void updateState('accounts', (all) => addPack(all, pack.accounts))
                show({ tone: 'good', text: `${pack.title}: ${plural(names, 'name')} on your overview.` })
              }}
              onUndo={() => {
                const gone = new Set(pack.accounts.map(accountKey))
                void updateState('accounts', (all) => all.filter((account) => !gone.has(accountKey(account))))
              }}
            />
          </li>
        )
      })}
    </ul>
  )
}

const Part = ({ id, title, about, children }: { id: string; title: string; about: string; children: ComponentChildren }) => (
  <section class="discover-part" aria-labelledby={id}>
    <h3 id={id}>{title}</h3>
    <p class="quiet">{about}</p>
    {children}
  </section>
)

/** A box for words to follow, with what is sent where said next to it. */
function WordsForm({ here, show }: { here: Here; show: Show }) {
  const [input, setInput] = useState('')
  return (
    <form
      class="words"
      onSubmit={(event) => {
        event.preventDefault()
        void followTheWords(input, here, show)
        setInput('')
      }}
    >
      <div class="row">
        <input type="text" aria-label="A word or phrase to follow" placeholder="A name, a product or a phrase, like Anthropic" maxLength={100} value={input} onInput={(event) => setInput(event.currentTarget.value)} />
        <button type="submit" class="button primary">
          Follow
        </button>
      </div>
      <p class="quiet">{WORDS_NOTE}</p>
    </form>
  )
}

export function Discover({ state, here, show }: { state: State; here: Here; show: Show }) {
  return (
    <section class="discover" aria-labelledby="discover-title">
      <h2 id="discover-title">Discover</h2>
      <Part id="words-title" title="Follow words" about="News from the last week and the most liked Bluesky posts that have them join your feed.">
        <WordsForm here={here} show={show} />
      </Part>
      <Part id="topics-title" title="Topics for your feed" about="Pick as many as you like. Chrome asks once for the sites of each topic.">
        <TopicPacks state={state} show={show} />
      </Part>
      <Part
        id="more-title"
        title="Hacker News, GitHub and Telegram"
        about="For the new versions of any GitHub project, or a public Telegram channel, paste its link in the box at the top: github.com/ollama/ollama, or t.me/telegram."
      >
        <TopicPacks state={state} show={show} packs={MORE_SOURCES} />
      </Part>
      <Part id="lists-title" title="People and companies for your overview" about="Each name gets a card with its accounts on X, Instagram, LinkedIn and Reddit.">
        <AccountPacks accounts={state.accounts} show={show} />
      </Part>
      <p class="quiet">
        <DataNote />
      </p>
    </section>
  )
}
