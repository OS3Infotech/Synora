import { describe, expect, mock, test } from 'bun:test'
import { createExternalLinkOpener } from './external-link'

const PAGE = 'https://example.com/post'

const setup = (answer: boolean | Promise<boolean>) => {
  const open = mock((_url: string) => {})
  const confirm = mock(async (_question: { message: string; detail: string }) => answer)
  const clock = { now: 0 }
  return { open, confirm, clock, openExternal: createExternalLinkOpener({ open, confirm, now: () => clock.now }) }
}

describe('createExternalLinkOpener', () => {
  test('opens web links without asking', async () => {
    const { open, confirm, openExternal } = setup(false)
    expect(await openExternal('https://example.org/a', PAGE)).toBe(true)
    expect(open).toHaveBeenCalledWith('https://example.org/a')
    expect(confirm).not.toHaveBeenCalled()
  })

  test('asks before another app is opened, naming the site and the link', async () => {
    const { open, confirm, openExternal } = setup(true)
    expect(await openExternal('mailto:me@example.org', PAGE)).toBe(true)
    expect(confirm.mock.calls[0][0].message).toContain('example.com')
    expect(confirm.mock.calls[0][0].detail).toContain('mailto:me@example.org')
    expect(open).toHaveBeenCalledWith('mailto:me@example.org')
  })

  test('opens nothing after a no, and does not ask again at once', async () => {
    const { open, confirm, clock, openExternal } = setup(false)
    expect(await openExternal('some-app://run', PAGE)).toBe(false)
    expect(await openExternal('some-app://run', PAGE)).toBe(false)
    expect(confirm).toHaveBeenCalledTimes(1)
    clock.now = 5000
    await openExternal('some-app://run', PAGE)
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(open).not.toHaveBeenCalled()
  })

  test('asks one question at a time', async () => {
    let answer!: (value: boolean) => void
    const { open, confirm, openExternal } = setup(new Promise<boolean>((resolve) => (answer = resolve)))
    const first = openExternal('some-app://one', PAGE)
    expect(await openExternal('some-app://two', 'https://other.example/')).toBe(false)
    answer(true)
    expect(await first).toBe(true)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(open.mock.calls).toEqual([['some-app://one']])
  })
})
