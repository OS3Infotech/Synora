import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import { is } from '@electron-toolkit/utils'
import { isFromAppWindow } from './trusted-sender'

export let mainWindow: BrowserWindow

export function setMainWindow(window: BrowserWindow) {
  mainWindow = window
}

export const isFromMainWindow = (event: IpcMainEvent | IpcMainInvokeEvent) =>
  isFromAppWindow(event, mainWindow, is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined)
