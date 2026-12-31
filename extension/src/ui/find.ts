import type { StoredPost } from '../shared/types'

export const wordsOf = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean)

/** Whether a post has every one of these words, in its text or in the name of who posted it. */
export function matchesPost(post: StoredPost, name: string | undefined, words: string[]): boolean {
  if (!words.length) return true
  const text = [name, post.by, post.handle, post.repostOf, post.text, post.quote?.text].join(' ').toLowerCase()
  return words.every((word) => text.includes(word))
}
