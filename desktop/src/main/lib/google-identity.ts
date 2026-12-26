import type { Session } from 'electron'
import { isGoogleAuthUrl } from './google-auth-popup'

// Google does not allow a browser to sign people in under another browser's name, so its sign-in
// pages are told what this app is. Other sites keep the name in `lib/useragent.ts`.
const SIGN_IN_PAGES = ['https://accounts.google.com/*', 'https://accounts.youtube.com/*']

export const withUserAgent = (headers: Record<string, string>, userAgent: string) => ({
  ...Object.fromEntries(Object.entries(headers).filter(([name]) => name.toLowerCase() !== 'user-agent')),
  'User-Agent': userAgent,
})

const attached = new WeakSet<Session>()

export function attachGoogleIdentity(ses: Session, ownUserAgent: string) {
  if (attached.has(ses)) return
  attached.add(ses)
  ses.webRequest.onBeforeSendHeaders({ urls: SIGN_IN_PAGES }, (details, callback) => {
    callback(
      isGoogleAuthUrl(details.url) ? { requestHeaders: withUserAgent(details.requestHeaders, ownUserAgent) } : {},
    )
  })
}
