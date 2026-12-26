import { expect, mock, test } from 'bun:test'
import { createPageBridge } from './bridge'

test('a web page gets content messages and nothing more', () => {
  const send = mock((..._args: unknown[]) => {})
  const sendToHost = mock((..._args: unknown[]) => {})
  const bridge = createPageBridge({ send, sendToHost })
  expect(Object.keys(bridge)).toEqual(['ipcRenderer'])
  expect(Object.keys(bridge.ipcRenderer).sort()).toEqual(['send', 'sendToHost'])

  bridge.ipcRenderer.send('channel:main', 'getProfileCookies')
  bridge.ipcRenderer.send('notification-click')
  bridge.ipcRenderer.sendToHost('activate-tab')
  expect(send).not.toHaveBeenCalled()
  expect(sendToHost).not.toHaveBeenCalled()

  bridge.ipcRenderer.send('channel:content', { type: 'download' })
  bridge.ipcRenderer.sendToHost('scroll', 1)
  expect(send).toHaveBeenCalledWith('channel:content', { type: 'download' })
  expect(sendToHost).toHaveBeenCalledWith('scroll', 1)
})
