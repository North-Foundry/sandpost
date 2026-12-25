import { ENVELOPE_COLORS, ENVELOPE_ROWS } from './envelope'

/**
 * When each part of the animation starts and ends, in milliseconds.
 */
export const TIMELINE = {
  form: [0, 1000],
  shines: [[1080, 1560], [1680, 2160]],
  scatter: [2300, 3800],
  reveal: [3050, 3780],
  end: 3820,
} as const

/**
 * How many grains one pixel of the mark is made of, along each side.
 */
export const GRAINS_PER_PIXEL = 10

/**
 * How many numbers describe a grain: its place from the middle of the paper, its colour, four random
 * numbers and whether it belongs to the mark.
 */
export const GRAIN_STRIDE = 10

/**
 * Grains that travel with the mark without being part of it.
 */
const LOOSE_GRAINS = 20_000

/**
 * How far from the middle the loose grains reach, counted in grains.
 */
const LOOSE_REACH = 176

/**
 * How many grains would span the window's shorter side, which leaves the paper about half of it.
 */
const WINDOW_SPAN = 474

/**
 * The middle of the paper on the grid of the mark, which its falling sand would pull off centre.
 */
const CENTER = { x: 10.5, y: 7 }

/**
 * Return a generator of repeatable numbers from zero to one, so every launch draws the same dust.
 */
function createRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Break the mark into grains and add the loose ones around it, as the numbers the graphics card reads.
 */
export function createGrains(): Float32Array {
  const random = createRandom(20261224)
  const values: number[] = []
  for (let index = 0; index < LOOSE_GRAINS; index++) {
    const angle = random() * Math.PI * 2
    const distance = Math.sqrt(random()) * LOOSE_REACH
    values.push(Math.cos(angle) * distance, Math.sin(angle) * distance * 0.8, 0, 0, 0, random(), random(), random(), random(), 0)
  }
  ENVELOPE_ROWS.forEach((row, rowIndex) => [...row].forEach((tone, columnIndex) => {
    if (tone === '.') return
    const color = ENVELOPE_COLORS[Number(tone)]!
    for (let y = 0; y < GRAINS_PER_PIXEL; y++) {
      for (let x = 0; x < GRAINS_PER_PIXEL; x++) {
        values.push(
          (columnIndex - CENTER.x) * GRAINS_PER_PIXEL + x + 0.5,
          (rowIndex - CENTER.y) * GRAINS_PER_PIXEL + y + 0.5,
          (color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255,
          random(), random(), random(), random(), 1,
        )
      }
    }
  }))
  return Float32Array.from(values)
}

/**
 * How many screen pixels a grain covers: the mark takes about half of the window's shorter side.
 */
export function grainSize(width: number, height: number): number {
  return Math.max(1, Math.round(Math.min(width, height) / WINDOW_SPAN))
}
