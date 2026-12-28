import path from 'path'
import { app, BrowserWindow, session, type WebPreferences } from 'electron'
import { is } from '@electron-toolkit/utils'
import contentJs from '@/assets/scripts/main.bjs?raw'
import { attachWebRtcProtection } from './webrtc.js'
import { uiClient } from 'main/ipc/ui'
import { normalizeDownloadUrl } from '@/content/download'
import { isHttpUrl } from './link-handling'
import { safeVideoName, writeNewFile } from './safe-download'

// The sites whose page finds its own video, and says where it is or hands it over.
const PAGE_HOSTS = new Set(['m.facebook.com', 'www.facebook.com', 'www.instagram.com', 'www.tiktok.com'])

const isPageUrl = (url: unknown): url is string => {
  try {
    const { protocol, host } = new URL(String(url))
    return protocol === 'https:' && PAGE_HOSTS.has(host)
  } catch {
    return false
  }
}

async function handleProtocolRequest(req: Request, callback: (url: string) => void): Promise<Response> {
  const url = req.url
  const ses = session.defaultSession

  try {
    const res = await ses.fetch(req, {
      bypassCustomProtocolHandlers: true,
    })
    if (req.url.startsWith('https://api.x.com/graphql/') && req.url.includes('TweetResultByRestId')) {
      const body = await res.text()
      const data = JSON.parse(body)
      const media = data.data.tweetResult.result.legacy.entities.media || []
      for (const entity of media) {
        const variants = entity.video_info?.variants || []
        const videoUrl = variants.at(-1)?.url
        callback(videoUrl)
        break
      }

      return new Response(body, {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers,
      })
    }

    return res
  } catch (error) {
    console.error('Protocol handling error:', error)
    return new Response('Error handling request', { status: 500 })
  }
}

export async function openDownloadWindow(url: string) {
  url = normalizeDownloadUrl(url)
  let win: BrowserWindow | undefined
  const webPreferences: WebPreferences = {
    sandbox: true,
  }

  const download = (videoUrl: unknown) => {
    if (win && typeof videoUrl === 'string' && isHttpUrl(videoUrl)) {
      ses.downloadURL(videoUrl)
      win.close()
      win = undefined
    }
  }

  const { host } = new URL(url)
  switch (host) {
    case 'm.facebook.com':
    case 'www.facebook.com':
    case 'www.instagram.com':
    case 'www.tiktok.com':
      webPreferences.preload = path.join(__dirname, '../preload/index.js')
      // The preload needs modules a sandboxed one cannot load.
      webPreferences.sandbox = false
      break
    case 'x.com':
      const ses = session.defaultSession
      ses.protocol.handle('https', (req) =>
        handleProtocolRequest(req, (videoUrl: string) => {
          download(videoUrl)
        }),
      )
      break
  }

  win = new BrowserWindow({
    width: 400,
    height: 800,
    autoHideMenuBar: true,
    webPreferences,
  })

  const { webContents } = win
  attachWebRtcProtection(webContents)
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.loadURL(url)
  const ses = session.defaultSession

  const saveFile = async (content: string, fileName: unknown) => {
    const outputPath = await writeNewFile(app.getPath('downloads'), safeVideoName(fileName), Buffer.from(content, 'base64'))
    uiClient.showDownloadToast(`Download finished: ${outputPath}`, outputPath)
    if (win) {
      win.close()
      win = undefined
    }
  }

  const onMessage = (payload: { type?: unknown; data?: any } | undefined) => {
    if (is.dev) {
      console.log('onMessage', payload?.type)
    }
    const data = payload?.data
    switch (payload?.type) {
      case 'download':
        download(data?.url)
        break
      case 'save-file':
        if (typeof data?.content !== 'string') break
        void saveFile(data.content, data.fileName).catch(() => {
          uiClient.showToast('Download failed')
        })
        break
      case 'redirect':
        if (!isPageUrl(data?.url)) break
        void win?.loadURL(data.url).then(() => {
          win?.webContents.executeJavaScript(contentJs)
          win?.webContents.executeJavaScript('window.Nora.getVideoUrl()')
        })
        break
    }
  }

  if (PAGE_HOSTS.has(host)) {
    // Listen on this window itself, so that no page in a tab can answer for it.
    webContents.on('ipc-message', (event, channel, payload) => {
      if (channel !== 'channel:content' || !win || win.isDestroyed()) return
      if (!event.senderFrame || event.senderFrame !== webContents.mainFrame || !isPageUrl(event.senderFrame.url)) return
      onMessage(payload)
    })
    webContents.executeJavaScript(contentJs)
    webContents.executeJavaScript('window.Nora.getVideoUrl()')
  }

  if (is.dev) {
    webContents.openDevTools()
  }

  win.on('closed', () => {
    win = undefined
  })
}
