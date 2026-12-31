/** What the pages ask of the worker, and what it answers. */
import type { FollowResult } from '../feed/follow'
import type { OpenedAs, OpenSiteOptions, OpenWorkspaceOptions, WorkspaceOpened } from '../workspace/open'
import type { LinkKind } from './links'

export interface Requests {
  follow: { args: { link: Extract<LinkKind, { kind: 'feed' | 'lookup' }>; name?: string; topic?: string }; answer: FollowResult }
  unfollow: { args: { key: string }; answer: void }
  check: { args: { keys?: string[] }; answer: { fresh: number; checked: number } }
  minScore: { args: { key: string; minScore?: number }; answer: void }
  read: { args: { keys?: string[] }; answer: void }
  openSite: { args: { url: string } & OpenSiteOptions; answer: OpenedAs }
  openPost: { args: { url: string; windowId: number; homeTabId?: number }; answer: void }
  openWorkspace: { args: { id: string } & OpenWorkspaceOptions; answer: WorkspaceOpened }
  closeWorkspace: { args: { id: string }; answer: void }
  openHome: { args: { windowId?: number }; answer: void }
}

export type RequestName = keyof Requests

export type Message = { [K in RequestName]: { name: K; args: Requests[K]['args'] } }[RequestName]

export type Reply = { value?: unknown; error?: string }

export async function ask<K extends RequestName>(name: K, args: Requests[K]['args']): Promise<Requests[K]['answer']> {
  const reply: Reply | undefined = await chrome.runtime.sendMessage({ name, args })
  if (!reply) throw new Error('Synora did not answer')
  if (reply.error) throw new Error(reply.error)
  return reply.value as Requests[K]['answer']
}
