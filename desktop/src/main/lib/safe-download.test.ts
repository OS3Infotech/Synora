import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { safeVideoName, writeNewFile } from './safe-download'

describe('safeVideoName', () => {
  test('keeps an ordinary name', () => {
    expect(safeVideoName('DAbc_123.mp4')).toBe('DAbc_123.mp4')
    expect(safeVideoName('clip.WEBM')).toBe('clip.WEBM')
    expect(safeVideoName('こんにちは.mp4')).toBe('こんにちは.mp4')
  })

  test('never leaves the folder', () => {
    const directory = path.resolve('/home/me/Downloads')
    for (const name of ['../../.bashrc', '/etc/passwd', '..\\..\\start.bat', 'C:\\x.mp4', '..', '../a.mp4', 'a/../../b.mp4']) {
      const safe = safeVideoName(name)
      expect(path.dirname(path.join(directory, safe))).toBe(directory)
      expect(path.win32.basename(safe)).toBe(safe)
      expect(safe).toMatch(/\.mp4$/)
    }
  })

  test('always names a video', () => {
    expect(safeVideoName('run.desktop')).toBe('run.desktop.mp4')
    expect(safeVideoName('notes.txt:stream')).toBe('notes.txt_stream.mp4')
    for (const name of [undefined, null, 5, {}, '', '.mp4', '...', 'CON', 'nul.mp4']) {
      expect(safeVideoName(name)).toBe('download.mp4')
    }
    expect(safeVideoName('a'.repeat(5000)).length).toBeLessThan(200)
  })
})

describe('writeNewFile', () => {
  let directory: string
  beforeEach(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'synora-download-'))
  })
  afterEach(() => fs.rm(directory, { recursive: true, force: true }))

  test('replaces nothing already there', async () => {
    const write = (text: string) => writeNewFile(directory, 'clip.mp4', Buffer.from(text))
    expect(await write('one')).toBe(path.join(directory, 'clip.mp4'))
    expect(await write('two')).toBe(path.join(directory, 'clip (1).mp4'))
    expect(await write('three')).toBe(path.join(directory, 'clip (2).mp4'))
    expect(await fs.readFile(path.join(directory, 'clip.mp4'), 'utf8')).toBe('one')
  })

  test('tells of a folder it cannot write to', async () => {
    expect(writeNewFile(path.join(directory, 'missing'), 'clip.mp4', Buffer.from(''))).rejects.toThrow()
  })
})
