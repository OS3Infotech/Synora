import type { ComponentChildren } from 'preact'
import { formatPostAge } from '@/lib/watch/posts'
import { isArticle } from '../shared/digest'
import { siteLabels, sourceName, sourcePage } from '../shared/links'
import { counts, scoreOf } from '../shared/popularity'
import { isUnread } from '../shared/posts-db'
import type { Source, SourceStatus, StoredPost } from '../shared/types'
import { IconButton, plural, SiteMark } from './parts'

/** An article is its title and how it starts; a social post is all text. */
export function splitText(post: StoredPost): { title?: string; body: string } {
  if (!isArticle(post)) return { body: post.text }
  const [title, ...rest] = post.text.split('\n\n')
  return title.length > 220 ? { body: post.text } : { title, body: rest.join('\n\n') }
}

/** A link that opens as posts do, and as any link does with a key held: in a new tab or window. */
export const PostLink = ({ post, onOpen, children, ...props }: { post: StoredPost; onOpen: (post: StoredPost) => void; children: ComponentChildren; class?: string }) => (
  <a
    {...props}
    href={post.url}
    target="_blank"
    rel="noreferrer"
    onClick={(event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return
      event.preventDefault()
      onOpen(post)
    }}
  >
    {children}
  </a>
)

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
  // Who it is by and where, unless the source says so already.
  const where = [post.by, post.site === 'rss' ? undefined : siteLabels[post.site]].filter((part) => part && !name.startsWith(part))
  const images = post.media?.length ? post.media.map((item) => item.thumb || (item.type === 'image' ? item.url : undefined)) : [post.image]
  const image = images.find(Boolean)?.replace(/^http:/, 'https:')
  const extra = (post.media?.length ?? 0) - 1
  // An account's likes are told once someone asks for a number of them.
  const score = source?.minScore && post.site !== 'news' ? scoreOf(post) : undefined
  const facts = post.facts ?? (score === undefined ? undefined : `${score.toLocaleString('en-US')} ${score === 1 ? counts(source!)?.replace(/s$/, '') : counts(source!)}`)
  return (
    <article class="post" data-unread={unread || undefined} data-key={post.key}>
      <header>
        <SiteMark title={name} url={source ? sourcePage(source, status) : post.url} app={post.site} icons={icons} />
        {source && onSource ? (
          <button type="button" class="link-button" onClick={() => onSource(source.key)}>
            {name}
          </button>
        ) : (
          <span>{name}</span>
        )}
        <span class="quiet">
          {where.map((part) => `${part} · `)}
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
      <PostLink class="post-link" post={post} onOpen={onOpen}>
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
      </PostLink>
      {(facts || post.discussion) && (
        <p class="post-facts quiet">
          {facts}
          {post.discussion && (
            <PostLink class="link-button" post={{ ...post, url: post.discussion.url }} onOpen={onOpen}>
              {post.discussion.count ? plural(post.discussion.count, 'comment') : 'Discussion'}
            </PostLink>
          )}
        </p>
      )}
      {Boolean(post.comments?.length) && (
        <ul class="comments" aria-label="Top comments">
          {post.comments!.map(({ by, text }) => (
            <li key={by + text}>
              <b>{by}</b> {text}
            </li>
          ))}
        </ul>
      )}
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
