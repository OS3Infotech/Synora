import type { IpcRenderer } from 'electron'

/**
 * What a web page's scripts may send: content messages only. In particular, never arbitrary IPC,
 * which could bypass the isolated notification click check.
 */
export const createPageBridge = (ipcRenderer: Pick<IpcRenderer, 'send' | 'sendToHost'>) => ({
  ipcRenderer: {
    sendToHost: (channel: string, ...args: unknown[]) => {
      if (channel !== 'activate-tab') ipcRenderer.sendToHost(channel, ...args)
    },
    send: (channel: string, ...args: unknown[]) => {
      if (channel === 'channel:content') ipcRenderer.send(channel, ...args)
    },
  },
})
