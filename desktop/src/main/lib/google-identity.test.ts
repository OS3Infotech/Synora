import { expect, test } from 'bun:test'
import type { Session } from 'electron'
import { attachGoogleIdentity } from './google-identity'

const OWN = 'Mozilla/5.0 Synora/1.0.1 Chrome/150.0.0.0 Electron/43.2.0 Safari/537.36'

test('Google sign-in pages are told what the app is, and nothing else is touched', () => {
  const listeners: [{ urls: string[] }, (details: any, callback: (answer: any) => void) => void][] = []
  const ses = {
    webRequest: { onBeforeSendHeaders: (...args: (typeof listeners)[number]) => listeners.push(args) },
  } as unknown as Session
  attachGoogleIdentity(ses, OWN)
  attachGoogleIdentity(ses, OWN)
  expect(listeners).toHaveLength(1)
  const [filter, listener] = listeners[0]
  expect(filter.urls).toEqual(['https://accounts.google.com/*', 'https://accounts.youtube.com/*'])

  const answer = (url: string) => {
    let result: any
    listener({ url, requestHeaders: { 'user-agent': 'Chrome/131.0.0.0', Accept: '*/*' } }, (value) => (result = value))
    return result
  }
  expect(answer('https://accounts.google.com/v3/signin')).toEqual({ requestHeaders: { Accept: '*/*', 'User-Agent': OWN } })
  expect(answer('https://x.com/home')).toEqual({})
})
