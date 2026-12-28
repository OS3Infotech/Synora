import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from 'electron'

/** Set on the app's own window alone: the preload gives the full bridge only where it finds this. */
export const APP_WINDOW_ARGUMENT = '--synora-app-window'

/** Whether an address is the app's own page: its packaged file, or the dev server while developing. */
export const isAppPageUrl = (url: string, devServerUrl?: string) => {
  try {
    const page = new URL(url)
    return page.protocol === 'file:' || (!!devServerUrl && page.origin === new URL(devServerUrl).origin)
  } catch {
    return false
  }
}

/**
 * Whether a message was sent by the app's own page. Tabs, sign-in popups and the download window
 * show web pages, so none of them counts, nor does a frame inside the app's page.
 */
export const isFromAppWindow = (
  event: Pick<IpcMainEvent | IpcMainInvokeEvent, 'sender' | 'senderFrame'>,
  appWindow: BrowserWindow | undefined,
  devServerUrl?: string,
) => {
  if (!appWindow || appWindow.isDestroyed()) return false
  const { sender, senderFrame } = event
  return (
    sender === appWindow.webContents &&
    !!senderFrame &&
    senderFrame === sender.mainFrame &&
    isAppPageUrl(senderFrame.url, devServerUrl)
  )
}
