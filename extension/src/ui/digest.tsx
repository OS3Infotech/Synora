import { useMemo } from 'preact/hooks'
import { formatPostAge } from '@/lib/watch/posts'
import { dayKey, isLimited, pickDigest, worthShowing } from '../shared/digest'
import { sourceName } from '../shared/links'
import { updateState } from '../shared/store'
import type { Source, State, StoredPost } from '../shared/types'
import { Icon } from './parts'
import { PostLink, splitText } from './post'

interface Props {
  posts: StoredPost[]
  byKey: Map<string, Source>
  state: State
  onOpen: (post: StoredPost) => void
}

/** The top posts since yesterday, above the feed. The feed below still has them all. */
export function Digest({ posts, byKey, state, onOpen }: Props) {
  const now = Date.now()
  const today = dayKey(now)
  const { digestLimits } = state.settings
  const items = useMemo(() => pickDigest(posts, now, { most: digestLimits, topicOf: (key) => byKey.get(key)?.topic }), [posts, today, byKey, digestLimits])
  if (!worthShowing(items, isLimited(digestLimits))) return null
  const folded = state.settings.digestFolded === today
  const nameOf = (post: StoredPost) => {
    const source = byKey.get(post.source)
    return source ? sourceName(source, state.status[source.key]) : post.handle
  }
  return (
    <section class="digest" aria-labelledby="digest-title">
      <header>
        <h2 id="digest-title">Top {items.length} since yesterday</h2>
        <button
          type="button"
          class="link-button"
          aria-expanded={!folded}
          aria-controls="digest-list"
          onClick={() => void updateState('settings', (settings) => ({ ...settings, digestFolded: folded ? '' : today }))}
        >
          <Icon name={folded ? 'down' : 'up'} /> {folded ? 'Show' : 'Hide for today'}
        </button>
      </header>
      <ol id="digest-list" hidden={folded}>
        {items.map(({ post, others }) => {
          const { title, body } = splitText(post)
          return (
            <li key={`${post.source}|${post.key}`} data-read={post.read || undefined}>
              <PostLink class="digest-link" post={post} onOpen={onOpen}>
                {title || body}
              </PostLink>
              <span class="quiet">
                {nameOf(post)} · {formatPostAge(post.createdAtMs, now)}
                {others.length > 0 && ' · also from '}
                {others.map((other, index) => (
                  <span key={other.source}>
                    {index > 0 && ', '}
                    <PostLink post={other} onOpen={onOpen}>
                      {nameOf(other)}
                    </PostLink>
                  </span>
                ))}
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
