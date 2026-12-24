import { describe, expect, it } from 'vitest'
import { createGrains, GRAIN_STRIDE, GRAINS_PER_PIXEL, grainSize, TIMELINE } from './dust'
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
      if (grains[index + GRAIN_STRIDE - 1] === 1) horizontal.push(grains[index]!)
    }
    const filled = ENVELOPE_ROWS.join('').replaceAll('.', '').length
    expect(horizontal).toHaveLength(filled * GRAINS_PER_PIXEL ** 2)
    expect(Math.min(...horizontal)).toBe(-13.5 * GRAINS_PER_PIXEL + 0.5)
  })

  it('makes the same dust every time', () => {
    expect(createGrains()).toEqual(createGrains())
  })
})

describe('grainSize', () => {
  it('grows with the window and never disappears', () => {
    expect(grainSize(2760, 1760)).toBe(4)
    expect(grainSize(200, 120)).toBe(1)
  })
})
