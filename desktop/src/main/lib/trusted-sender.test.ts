import { describe, expect, test } from 'bun:test'
import type { BrowserWindow } from 'electron'
import { isAppPageUrl, isFromAppWindow } from './trusted-sender'

const APP_PAGE = 'file:///opt/Synora/resources/app.asar/out/renderer/index.html'

const contents = (url: string) => {
  const mainFrame = { url }
  return { mainFrame } as unknown as Electron.WebContents
}
const windowOf = (webContents: Electron.WebContents, destroyed = false) =>
  ({ webContents, isDestroyed: () => destroyed }) as unknown as BrowserWindow

describe('isFromAppWindow', () => {
  const app = contents(APP_PAGE)

  test('takes messages of the app page', () => {
    expect(isFromAppWindow({ sender: app, senderFrame: app.mainFrame }, windowOf(app))).toBe(true)
  })

  test('refuses every other window, tab and frame', () => {
    const other = contents('https://www.instagram.com/reel/1/')
    expect(isFromAppWindow({ sender: other, senderFrame: other.mainFrame }, windowOf(app))).toBe(false)
    const inner = { url: APP_PAGE } as Electron.WebFrameMain
    expect(isFromAppWindow({ sender: app, senderFrame: inner }, windowOf(app))).toBe(false)
    expect(isFromAppWindow({ sender: app, senderFrame: null }, windowOf(app))).toBe(false)
  })

  test('refuses the app window once it shows a web page, or is gone', () => {
    const moved = contents('https://example.com/')
    expect(isFromAppWindow({ sender: moved, senderFrame: moved.mainFrame }, windowOf(moved))).toBe(false)
    expect(isFromAppWindow({ sender: app, senderFrame: app.mainFrame }, windowOf(app, true))).toBe(false)
    expect(isFromAppWindow({ sender: app, senderFrame: app.mainFrame }, undefined)).toBe(false)
  })
})

test('the dev server is the app page only while developing', () => {
  expect(isAppPageUrl('http://localhost:5173/#/tab', 'http://localhost:5173')).toBe(true)
  expect(isAppPageUrl('http://localhost:5173/')).toBe(false)
  expect(isAppPageUrl('http://localhost:51730/', 'http://localhost:5173')).toBe(false)
  expect(isAppPageUrl('')).toBe(false)
})
