import { describe, expect, it } from 'vitest'
import { createGrains, GRAIN_STRIDE, PIECE_COUNT, PIXEL_SQUARES, placePieces, TIMELINE, UNITS_PER_PIXEL, unitSize } from './dust'
import { ENVELOPE_ROWS } from './envelope'

describe('TIMELINE', () => {
  it('shows the finished mark for more than a second, with both shines inside', () => {
    expect(TIMELINE.scatter[0] - TIMELINE.form[1]).toBeGreaterThan(1200)
    for (const [start, end] of TIMELINE.shines) {
      expect(start).toBeGreaterThan(TIMELINE.form[1])
      expect(end).toBeLessThan(TIMELINE.scatter[0])
    }
  })

  it('uncovers the app before it ends', () => {
    expect(TIMELINE.reveal[1]).toBeLessThan(TIMELINE.end)
  })
})

describe('PIXEL_SQUARES', () => {
  it('covers a pixel of the mark once, without gaps', () => {
    const covered = PIXEL_SQUARES.flatMap(([left, top, side]) => (
      Array.from({ length: side ** 2 }, (_, index) => `${left + index % side},${top + Math.floor(index / side)}`)
    ))
    const whole = Array.from({ length: UNITS_PER_PIXEL ** 2 }, (_, index) => (
      `${index % UNITS_PER_PIXEL},${Math.floor(index / UNITS_PER_PIXEL)}`
    ))
    expect(covered.sort()).toEqual(whole.sort())
  })
})

describe('createGrains', () => {
  it('fills every pixel of the mark and keeps the paper in the middle', () => {
    const grains = createGrains()
    const leftEdges: number[] = []
    for (let index = 0; index < grains.length; index += GRAIN_STRIDE) {
      if (grains[index + GRAIN_STRIDE - 3] === 1) leftEdges.push(grains[index] - grains[index + GRAIN_STRIDE - 1] / 2)
    }
    const filled = ENVELOPE_ROWS.join('').replaceAll('.', '').length
    const falling = 54
    expect(leftEdges).toHaveLength((filled + falling) * PIXEL_SQUARES.length)
    expect(Math.min(...leftEdges)).toBe(-10.5 * UNITS_PER_PIXEL)
  })

  it('makes the same dust every time', () => {
    expect(createGrains()).toEqual(createGrains())
  })
})

describe('placePieces', () => {
  /**
   * The crumbs in the air at a moment, as cells moved right and down and how solid they are.
   */
  function airborne(time: number): number[][] {
    const places = placePieces(time)
    return Array.from({ length: PIECE_COUNT }, (_, piece) => [...places.subarray(piece * 3, piece * 3 + 3)])
      .filter(([x, y, opacity]) => opacity > 0 && (x !== 0 || y !== 0))
  }

  it('keeps the mark whole while it forms, then lets its corner fall', () => {
    expect(airborne(TIMELINE.form[0])).toHaveLength(0)
    expect(airborne(TIMELINE.scatter[0]).length).toBeGreaterThan(10)
  })

  it('moves crumbs from cell to cell and stops them when the mark scatters', () => {
    expect(airborne(2000).every(([x, y]) => Number.isInteger(x) && Number.isInteger(y))).toBe(true)
    expect(placePieces(TIMELINE.scatter[1])).toEqual(placePieces(TIMELINE.scatter[0]))
  })
})

describe('unitSize', () => {
  it('grows with the window and never disappears', () => {
    expect(unitSize(2760, 1760)).toBe(4)
    expect(unitSize(200, 120)).toBe(1)
  })
})
