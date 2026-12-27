import { FALL, fallAt, GAP, LOOP, planCrumbling, STEPS_PER_SECOND, type Cell } from './crumble'
import { ENVELOPE_COLORS, ENVELOPE_ROWS, ENVELOPE_SANDS } from './envelope'

/**
 * When each part of the animation starts and ends, in milliseconds.
 */
export const TIMELINE = {
  form: [0, 1000],
  shines: [[1080, 1560], [1680, 2160]],
  scatter: [2300, 3800],
  reveal: [3050, 3780],
  end: 3820
} as const

/**
 * How many units one pixel of the mark measures along each side. Places and sizes are counted in them.
 */
export const UNITS_PER_PIXEL = 10

/**
 * The squares that come together into one pixel of the mark, as their left, top and side. Together
 * they cover the pixel without overlapping.
 */
export const PIXEL_SQUARES: readonly (readonly [number, number, number])[] = [
  [0, 0, 5], [5, 0, 5], [0, 5, 5], [5, 5, 5]
]

/**
 * How many numbers describe a grain: its place from the middle of the paper, its colour, four random
 * numbers, whether it belongs to the mark, the piece of the mark it moves with and its side.
 */
export const GRAIN_STRIDE = 12

/**
 * When the corner of the mark, which lands first, starts to crumble, in milliseconds.
 */
const CRUMBLE_START = 850

/**
 * Grains that travel with the mark without being part of it.
 */
const LOOSE_GRAINS = 2500

/**
 * The smallest and the largest side of a loose grain.
 */
const LOOSE_SIDES = [2, 7] as const

/**
 * How far from the middle the loose grains reach, in units.
 */
const LOOSE_REACH = 176

/**
 * How many units span the window's shorter side, which leaves the paper about half of it.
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
 * The cells of the mark, row by row.
 */
const envelope: Cell[] = ENVELOPE_ROWS.flatMap((line, row) => [...line].flatMap((tone, column) => (
  tone === '.' ? [] : [{ column, row, color: ENVELOPE_COLORS[Number(tone)] }]
)))

const { edge, crumbs, trajectories } = planCrumbling(envelope, ENVELOPE_SANDS)

/**
 * How many pieces the mark is made of: the paper, which stays, then the cells of its edge and the
 * crumbs that fall from them.
 */
export const PIECE_COUNT = 1 + edge.length + crumbs.length

/**
 * Return when a piece comes loose, in milliseconds. The animation is shorter than the loop of the logo,
 * so it happens once.
 */
function looseFrom(delay: number): number {
  const first = delay * 1000
  return first + Math.ceil((CRUMBLE_START - first) / (LOOP * 1000)) * LOOP * 1000
}

/**
 * Return where every piece is at a moment, as three numbers: the cells it moved right and down, and how
 * solid it is. When the mark scatters the pieces stop where they are and break up into their grains.
 */
export function placePieces(time: number): Float32Array {
  const moment = Math.min(time, TIMELINE.scatter[0])
  const missing = (delay: number): boolean => {
    const elapsed = moment - looseFrom(delay)
    return elapsed >= 0 && elapsed < GAP * LOOP * 1000
  }
  return Float32Array.from([
    0, 0, 1,
    ...edge.flatMap(({ delay }) => [0, 0, missing(delay) ? 0 : 1]),
    ...crumbs.flatMap(({ delay, trajectory }) => {
      const elapsed = (moment - looseFrom(delay)) / 1000
      if (elapsed < 0 || elapsed >= FALL) return [0, 0, 0]
      const { x, y, opacity } = fallAt(trajectories[trajectory], Math.floor(elapsed * STEPS_PER_SECOND) / STEPS_PER_SECOND)
      return [x, y, opacity]
    })
  ])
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
    values.push(Math.cos(angle) * distance, Math.sin(angle) * distance * 0.8, 0, 0, 0, random(), random(), random(), random(), 0, 0, LOOSE_SIDES[0] + (LOOSE_SIDES[1] - LOOSE_SIDES[0]) * random() ** 2)
  }
  const breakUp = ({ column, row, color }: Cell, piece: number): void => {
    const [red, green, blue] = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16) / 255)
    for (const [left, top, side] of PIXEL_SQUARES) {
      values.push(
        (column - CENTER.x) * UNITS_PER_PIXEL + left + side / 2,
        (row - CENTER.y) * UNITS_PER_PIXEL + top + side / 2,
        red, green, blue,
        random(), random(), random(), random(), 1, piece, side
      )
    }
  }
  const loose = edge.map(({ cell }) => cell)
  envelope.forEach((cell) => breakUp(cell, loose.indexOf(cell) + 1))
  crumbs.forEach(({ cell }, index) => breakUp(cell, 1 + edge.length + index))
  return Float32Array.from(values)
}

/**
 * How many screen pixels a unit covers: the mark takes about half of the window's shorter side.
 */
export function unitSize(width: number, height: number): number {
  return Math.max(1, Math.round(Math.min(width, height) / WINDOW_SPAN))
}
