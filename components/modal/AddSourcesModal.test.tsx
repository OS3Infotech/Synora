import { afterAll, afterEach, beforeEach, expect, it, mock } from 'bun:test'
import React, { act } from 'react'
import TestRenderer from 'react-test-renderer'
import '../../test/component'
import { SOCIAL_FEED_TIMELINE_ID } from '@/lib/feed-tab'

const actualForm = { ...(await import('./FormModal')) }
mock.module('./FormModal', () => ({ FormModal: ({ children }: { children: React.ReactNode }) => children }))
afterAll(() => {
  mock.module('./FormModal', () => actualForm)
})
mock.module('expo-clipboard', () => ({ getStringAsync: async () => '' }))
const { AddSourcesModal } = await import('./AddSourcesModal')
const { ui$ } = await import('@/states/ui')
const { watch$ } = await import('@/states/watch')

const reset = () => {
  ui$.addSourcesModal.set(null)
  watch$.profiles.set([])
}
beforeEach(reset)
afterEach(reset)

it('lists a pasted profile link, ready to add', async () => {
  let renderer!: TestRenderer.ReactTestRenderer
  ui$.addSourcesModal.set({ tabId: 'feed', timelineId: SOCIAL_FEED_TIMELINE_ID })
  try {
    await act(async () => {
      renderer = TestRenderer.create(<AddSourcesModal />)
    })
    const input = renderer.root.findByType('TextInput' as never)
    await act(async () => input.props.onChangeText('https://www.instagram.com/natgeo/'))
    expect(JSON.stringify(renderer.toJSON())).toContain('natgeo')
  } finally {
    await act(async () => renderer?.unmount())
  }
})
