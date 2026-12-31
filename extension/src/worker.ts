/** The background worker: checks the feeds, keeps the badge, and opens sites for the pages. */
import { checkSources, setMinScore, updateBadge } from './feed/check'
import { dropReplaced, follow, unfollow } from './feed/follow'
import { safeUrl } from './shared/links'
import type { Message, Reply } from './shared/messages'
import { tidyMinScore } from './shared/popularity'
import { listPosts, markRead } from './shared/posts-db'
import { postsChanged, readState } from './shared/store'
import { closeWorkspace, openHome, openPost, openSite, openWorkspace } from './workspace/open'
import { forgetTab } from './workspace/session'

const CHECK_ALARM = 'check-feeds'
/** How often to look for sources whose time has come; each has its own interval. */
const LOOK_EVERY_MINUTES = 5

const webUrl = (url: string) => {
  const safe = safeUrl(url)
  if (!safe) throw new Error('Not a web address')
  return safe
}

async function handle(message: Message): Promise<unknown> {
  switch (message.name) {
    case 'follow': {
      const { link, name, topic } = message.args
      const result = await follow(link, { name, topic })
      await dropReplaced()
      return result
    }
    case 'unfollow':
      return unfollow(message.args.key)
    case 'check': {
      const result = await checkSources({ manual: true, keys: message.args.keys })
      await dropReplaced()
      return result
    }
    case 'minScore':
      return setMinScore(message.args.key, tidyMinScore(message.args.minScore))
    case 'read':
      // Without keys, all that show. A post that waits for its score is still unread when it gets there.
      await markRead(message.args.keys ?? (await listPosts((await readState()).sources)).map(({ key }) => key))
      await postsChanged()
      return updateBadge()
    case 'openSite':
      return openSite(webUrl(message.args.url), message.args)
    case 'openPost':
      return openPost(webUrl(message.args.url), message.args)
    case 'openWorkspace': {
      const { id, ...options } = message.args
      const workspace = (await readState()).workspaces.find((item) => item.id === id)
      if (!workspace) throw new Error('This workspace is gone')
      return openWorkspace(workspace, options)
    }
    case 'closeWorkspace':
      return closeWorkspace(message.args.id)
    case 'openHome':
      return openHome(message.args.windowId)
  }
}

chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse: (reply: Reply) => void) => {
  handle(message).then(
    (value) => sendResponse({ value }),
    (error) => {
      console.error('Synora', message.name, error)
      sendResponse({ error: error instanceof Error ? error.message : String(error) })
    },
  )
  // Keeps the channel open for the answer.
  return true
})

/** An alarm can be lost when Chrome or the extension is updated, so it is looked for at each start. */
async function setUp() {
  if (!(await chrome.alarms.get(CHECK_ALARM))) {
    await chrome.alarms.create(CHECK_ALARM, { delayInMinutes: 1, periodInMinutes: LOOK_EVERY_MINUTES })
  }
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  await updateBadge()
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  void setUp()
  if (reason === 'install') void openHome()
})

chrome.runtime.onStartup.addListener(() => void setUp())

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== CHECK_ALARM) return
  if ((await readState()).settings.background) await checkSources({ manual: false })
})

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-home') void openHome(tab?.windowId)
})

chrome.tabs.onRemoved.addListener((tabId) => void forgetTab(tabId))

// The permission is optional, and the API is not there until it is given.
chrome.notifications?.onClicked.addListener(() => void openHome())

chrome.permissions.onAdded.addListener(({ origins, permissions }) => {
  if (permissions?.includes('notifications')) chrome.notifications?.onClicked.addListener(() => void openHome())
  // Sources that waited for this access are read at once.
  if (origins?.length) void checkWaiting()
})

async function checkWaiting() {
  const { status } = await readState()
  const keys = Object.entries(status).flatMap(([key, item]) => (item.error === 'permission' ? [key] : []))
  if (keys.length) await checkSources({ manual: true, keys })
}
