import path from 'node:path'
import fs from 'node:fs/promises'
import { sanitizeDownloadName } from '../../../../content/blob-download'

const VIDEO_EXTENSION = /\.(mp4|m4v|mov|webm)$/i
// Names Windows keeps for devices, with any extension.
const RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)$/i
const MAX_BASE_LENGTH = 120

/** A name a page gave its video, made safe to use as a file in Downloads. */
export const safeVideoName = (name: unknown) => {
  const safe = sanitizeDownloadName(typeof name === 'string' ? name : '').replace(/[<>:"|?*]/g, '_')
  const extension = safe.match(VIDEO_EXTENSION)?.[0] ?? '.mp4'
  const base = safe
    .replace(VIDEO_EXTENSION, '')
    // A leading dot hides the file, and Windows drops dots and spaces at the end.
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, MAX_BASE_LENGTH)
  return `${!base || RESERVED_NAME.test(base.split('.')[0]) ? 'download' : base}${extension}`
}

/** Writes a file under a name not already there, so that nothing in the folder is replaced. */
export const writeNewFile = async (directory: string, name: string, content: Uint8Array) => {
  const { name: base, ext } = path.parse(name)
  for (let i = 0; ; i++) {
    const target = path.join(directory, i ? `${base} (${i})${ext}` : name)
    try {
      await fs.writeFile(target, content, { flag: 'wx' })
      return target
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
}
