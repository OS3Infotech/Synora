import type { Area } from '../shared/types'

/** Narrower than this a site switches to its phone layout or is cut off. */
const MIN_TILE_WIDTH = 420

/** Where to put this many windows so that they fill the area, in rows of equal columns. */
export function tileRects(count: number, area: Area): Area[] {
  if (count < 1) return []
  const fit = Math.max(1, Math.floor(area.width / MIN_TILE_WIDTH))
  // Up to three side by side; more go in rows, unless the screen is wide enough for all of them.
  const columns = count <= Math.min(fit, 3) || count <= Math.floor(fit * 0.8) ? count : Math.min(fit, Math.ceil(Math.sqrt(count)))
  const rows = Math.ceil(count / columns)
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns)
    const inRow = row === rows - 1 ? count - row * columns : columns
    const column = index % columns
    const left = Math.round((column * area.width) / inRow)
    const top = Math.round((row * area.height) / rows)
    return {
      left: area.left + left,
      top: area.top + top,
      width: Math.round(((column + 1) * area.width) / inRow) - left,
      height: Math.round(((row + 1) * area.height) / rows) - top,
    }
  })
}

/** More windows than this are too small to use, so the sites go in one tab group instead. */
export const MAX_TILES = 6
