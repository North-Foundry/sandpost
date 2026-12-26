import { describe, expect, it } from 'vitest'
import { createGrains, GRAIN_STRIDE, GRAINS_PER_PIXEL, grainSize, PIECE_COUNT, placePieces, TIMELINE } from './dust'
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

describe('createGrains', () => {
  it('fills every pixel of the mark and keeps the paper in the middle', () => {
    const grains = createGrains()
    const horizontal: number[] = []
    for (let index = 0; index < grains.length; index += GRAIN_STRIDE) {
      if (grains[index + GRAIN_STRIDE - 2] === 1) horizontal.push(grains[index])
    }
    const filled = ENVELOPE_ROWS.join('').replaceAll('.', '').length
    const falling = 54
    expect(horizontal).toHaveLength((filled + falling) * GRAINS_PER_PIXEL ** 2)
    expect(Math.min(...horizontal)).toBe(-10.5 * GRAINS_PER_PIXEL + 0.5)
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

describe('grainSize', () => {
  it('grows with the window and never disappears', () => {
    expect(grainSize(2760, 1760)).toBe(4)
    expect(grainSize(200, 120)).toBe(1)
  })
})
