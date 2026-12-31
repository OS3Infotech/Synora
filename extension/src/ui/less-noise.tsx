/** Choosing what to leave out: posts few people cared for, and more stories from one topic than someone wants. */
import { useEffect, useState } from 'preact/hooks'
import { MOST_PER_TOPIC } from '../shared/digest'
import { sourceName } from '../shared/links'
import { ask } from '../shared/messages'
import { counts, filterable, tidyMinScore } from '../shared/popularity'
import { heldBack } from '../shared/posts-db'
import { updateState } from '../shared/store'
import type { Source, State, StoredPost } from '../shared/types'
import { plural } from './parts'

const inFull = (number: number) => number.toLocaleString('en-US')

/** The box for the fewest points, likes, stars or views, with what is counted after it. */
const MinScoreBox = ({ source, name }: { source: Source; name: string }) => (
  <span class="amount">
    <input
      type="number"
      min={1}
      step={1}
      inputMode="numeric"
      placeholder="0"
      aria-label={`Fewest ${counts(source)} for a post of ${name}`}
      key={`${source.key}|${source.minScore}`}
      defaultValue={source.minScore}
      onChange={(event) => void ask('minScore', { key: source.key, minScore: tidyMinScore(event.currentTarget.value) })}
    />{' '}
    {counts(source)}
  </span>
)

/** On the page of a source, when it tells how popular its posts are. */
export function SourceMinScore({ source, name, posts }: { source: Source; name: string; posts: StoredPost[] }) {
  const [waiting, setWaiting] = useState(0)
  useEffect(() => {
    let gone = false
    void heldBack(source).then((count) => !gone && setWaiting(count))
    return () => {
      gone = true
    }
  }, [source, posts])
  if (!counts(source)) return null
  return (
    <>
      <span class="min-score">
        At least <MinScoreBox source={source} name={name} />
      </span>
      {Boolean(source.minScore) && (
        <p class="quiet">
          {waiting
            ? `${plural(waiting, 'post')} with fewer than ${inFull(source.minScore!)} ${counts(source)} ${waiting === 1 ? 'is' : 'are'} left out. One that gets there later shows as new, if its site still lists it then.`
            : `Posts with fewer than ${inFull(source.minScore!)} ${counts(source)} are left out. There are none now.`}
          {source.site === 'words' && ' News has no likes, so all of it shows.'}
        </p>
      )}
    </>
  )
}

export function PopularitySettings({ state }: { state: State }) {
  const sources = filterable(state.sources)
    .map((source) => ({ source, name: sourceName(source, state.status[source.key]) }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return (
    <section>
      <h3>Only popular posts</h3>
      <p class="quiet">Choose how many points, likes, stars or views a post needs before it shows. Leave a box empty to see everything.</p>
      {sources.map(({ source, name }) => (
        <div class="field" key={source.key}>
          <span>{name}</span>
          <MinScoreBox source={source} name={name} />
        </div>
      ))}
      <p class="quiet">
        {sources.length ? 'This works' : 'None of your sources tells this yet. It works'} for Hacker News, GitHub trending, Telegram, Bluesky, Mastodon and the Bluesky posts that followed words find. Blogs, newsletters, news and
        GitHub releases do not tell how popular a post is, so theirs always show.
      </p>
    </section>
  )
}

/** How many stories each topic gets in the digest. */
export function TopicLimits({ state }: { state: State }) {
  const { digestLimits } = state.settings
  const topics = [...new Set(state.sources.map(({ topic }) => topic ?? ''))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b))
  if (!topics.length) return null
  const choose = (topic: string, value: string) =>
    updateState('settings', (settings) => {
      const { [topic]: _old, ...rest } = settings.digestLimits
      return { ...settings, digestLimits: value ? { ...rest, [topic]: Number(value) } : rest }
    })
  return (
    <fieldset class="topic-limits">
      <legend>Stories from each topic</legend>
      <p class="quiet">A topic with a number gets that many, if it has them. The other topics share what is left of the 10 places.</p>
      {topics.map((topic) => (
        <label class="field" key={topic}>
          <span>{topic || 'Sources without a topic'}</span>
          <select value={Object.hasOwn(digestLimits, topic) ? String(digestLimits[topic]) : ''} onChange={(event) => void choose(topic, event.currentTarget.value)}>
            <option value="">As many as fit</option>
            <option value="0">None</option>
            {Array.from({ length: MOST_PER_TOPIC }, (_, index) => (
              <option key={index} value={String(index + 1)}>
                {index + 1}
              </option>
            ))}
          </select>
        </label>
      ))}
    </fieldset>
  )
}
