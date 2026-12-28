import { formatPostAge } from '@/lib/watch/posts'
import { watchSiteLabels } from '@/lib/watch/types'
import { sourceName, sourcePage } from '../shared/links'
import { isUnread } from '../shared/posts-db'
import type { Source, SourceStatus, StoredPost } from '../shared/types'
import { IconButton, SiteMark } from './parts'

const ARTICLE_SITES = new Set(['rss', 'medium', 'substack', 'wordpress'])

/** An article is its title and how it starts; a social post is all text. */
export function splitText(post: StoredPost): { title?: string; body: string } {
  if (!ARTICLE_SITES.has(post.site)) return { body: post.text }
  const [title, ...rest] = post.text.split('\n\n')
  return title.length > 220 ? { body: post.text } : { title, body: rest.join('\n\n') }
}

export interface PostProps {
  post: StoredPost
  source?: Source
  status?: SourceStatus
  icons: boolean
  saved: boolean
  onOpen: (post: StoredPost) => void
  onSave: (post: StoredPost, saved: boolean) => void
  onSource?: (key: string) => void
}

export function Post({ post, source, status, icons, saved, onOpen, onSave, onSource }: PostProps) {
  const { title, body } = splitText(post)
  const name = source ? sourceName(source, status) : post.handle
  const unread = isUnread(post)
  const images = post.media?.length ? post.media.map((item) => item.thumb || (item.type === 'image' ? item.url : undefined)) : [post.image]
  const image = images.find(Boolean)?.replace(/^http:/, 'https:')
  const extra = (post.media?.length ?? 0) - 1
  return (
    <article class="post" data-unread={unread || undefined} data-key={post.key}>
      <header>
        <SiteMark title={name} url={source ? sourcePage(source, status) : post.url} icons={icons} />
        {source && onSource ? (
          <button type="button" class="link-button" onClick={() => onSource(source.key)}>
            {name}
          </button>
        ) : (
          <span>{name}</span>
        )}
        <span class="quiet">
          {post.site !== 'rss' && `${watchSiteLabels[post.site]} · `}
          <time dateTime={new Date(post.createdAtMs).toISOString()} title={new Date(post.createdAtMs).toLocaleString()}>
            {formatPostAge(post.createdAtMs, Date.now())}
          </time>
          {post.repostOf && ` · reposted from @${post.repostOf}`}
        </span>
        {unread && <span class="new">New</span>}
        <span class="post-actions">
          <IconButton icon="bookmark" label={saved ? 'Remove from saved' : 'Save for later'} pressed={saved} onClick={() => onSave(post, !saved)} />
        </span>
      </header>
      <a
        class="post-link"
        href={post.url}
        target="_blank"
        rel="noreferrer"
        onClick={(event) => {
          // With a key held, Chrome opens it in a new tab or window, as anywhere.
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return
          event.preventDefault()
          onOpen(post)
        }}
      >
        <span class="post-text">
          {title && <strong>{title}</strong>}
          {body && <span class="body">{body}</span>}
          {post.quote && (
            <span class="quote">
              <b>{post.quote.name || `@${post.quote.handle}`}</b> {post.quote.text}
            </span>
          )}
        </span>
        {image && (
          <span class="thumb">
            <img src={image} alt="" loading="lazy" referrerpolicy="no-referrer" onError={(event) => event.currentTarget.parentElement?.setAttribute('hidden', '')} />
            {extra > 0 && <span class="more">+{extra}</span>}
          </span>
        )}
      </a>
    </article>
  )
}

/** The day a post is under: Today, Yesterday, or its date. */
export function dayLabel(time: number, now = Date.now()): string {
  const day = (value: number) => new Date(value).setHours(0, 0, 0, 0)
  const ago = Math.round((day(now) - day(time)) / 86_400_000)
  if (ago <= 0) return 'Today'
  if (ago === 1) return 'Yesterday'
  const date = new Date(time)
  return date.toLocaleDateString(undefined, {
    weekday: ago < 7 ? 'long' : undefined,
    month: 'long',
    day: 'numeric',
    year: date.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric',
  })
}
