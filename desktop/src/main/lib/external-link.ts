import { isHttpUrl } from './link-handling'

// After a no, how long a page is not listened to, so that it cannot ask over and over.
const ASK_AGAIN_MS = 5000
const MAX_SHOWN_LENGTH = 200

export interface ExternalLinkDeps {
  open: (url: string) => unknown
  /** Asks the person whether to go on, and tells their answer. */
  confirm: (question: { message: string; detail: string }) => Promise<boolean>
  now?: () => number
}

const siteOf = (pageUrl: string) => {
  try {
    return new URL(pageUrl).host
  } catch {
    return ''
  }
}

/**
 * Opens a link of a web page outside the app. Web links go to the browser as they are; any other
 * type starts another program, so the person is asked first.
 */
export const createExternalLinkOpener = ({ open, confirm, now = Date.now }: ExternalLinkDeps) => {
  let asking = false
  const refusedAt = new Map<string, number>()

  return async (url: string, pageUrl: string) => {
    if (isHttpUrl(url)) {
      await open(url)
      return true
    }
    const site = siteOf(pageUrl)
    if (asking || now() - (refusedAt.get(site) ?? -Infinity) < ASK_AGAIN_MS) return false

    asking = true
    try {
      const shown = url.length > MAX_SHOWN_LENGTH ? `${url.slice(0, MAX_SHOWN_LENGTH)}…` : url
      const allowed = await confirm({
        message: `${site || 'This page'} wants to open another app`,
        detail: `Continue only if you expected this.\n\n${shown}`,
      })
      if (!allowed) {
        refusedAt.set(site, now())
        return false
      }
      refusedAt.delete(site)
    } finally {
      asking = false
    }
    await open(url)
    return true
  }
}
