import { describe, expect, test } from 'bun:test'
import { tileRects } from './layout'

const screen = { left: 0, top: 25, width: 1440, height: 875 }

describe('tiled windows', () => {
  test('fill the screen without gaps or overlaps, for any number of sites', () => {
    for (const area of [screen, { left: -1920, top: 0, width: 1920, height: 1040 }, { left: 0, top: 0, width: 800, height: 600 }]) {
      for (let count = 1; count <= 8; count++) {
        const rects = tileRects(count, area)
        expect(rects).toHaveLength(count)
        expect(rects.reduce((sum, rect) => sum + rect.width * rect.height, 0)).toBe(area.width * area.height)
        for (const [i, a] of rects.entries()) {
          expect(a.left >= area.left && a.top >= area.top && a.left + a.width <= area.left + area.width && a.top + a.height <= area.top + area.height).toBe(true)
          for (const b of rects.slice(i + 1)) {
            expect(a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height).toBe(false)
          }
        }
      }
    }
  })

  test('three stand side by side, and four as two by two', () => {
    expect(tileRects(3, screen).map(({ left, width, height }) => [left, width, height])).toEqual([
      [0, 480, 875],
      [480, 480, 875],
      [960, 480, 875],
    ])
    expect(new Set(tileRects(4, screen).map(({ top }) => top)).size).toBe(2)
  })
})
