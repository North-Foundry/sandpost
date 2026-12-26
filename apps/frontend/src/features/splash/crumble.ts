/**
 * How the worn corner of the mark crumbles: which cells come loose, when, and how they fall. The
 * animated logo (`apps/desktop/icon/logo.ts`) and the opening animation both follow it, so the sand is
 * the same in both. Nothing is imported here, because the logo is drawn by Node without a bundler.
 */

/**
 * Seconds after which the crumbling starts again, and how long a crumb falls.
 */
export const LOOP = 4.8
export const FALL = 1.7

/**
 * The part of the loop in which a cell of the edge is missing, after it came loose.
 */
export const GAP = 0.26

/**
 * Steps in a second of a fall: a crumb moves from cell to cell, never between them.
 */
export const STEPS_PER_SECOND = 14

/**
 * How many crumbs fall in a loop, and how many different ways they fall.
 */
const FALLING_CRUMBS = 54
const TRAJECTORIES = 24

/**
 * A coloured cell of the mark.
 */
export interface Cell { column: number, row: number, color: string }

/**
 * What makes a fall different from another, in cells and seconds.
 */
export interface Trajectory { speed: number, drop: number, gravity: number, sway: number }

/**
 * Return a generator of repeatable numbers from zero to one, so the mark is the same every time.
 */
function createRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

/**
 * Return the moment of the loop in which something comes loose, in seconds before its start. The
 * moments are spread in an order that keeps neighbours apart.
 */
function delay(index: number): number {
  return (index * 29 % FALLING_CRUMBS) / FALLING_CRUMBS * LOOP - LOOP
}

/**
 * Plan the crumbling of an envelope, given its cells row by row: the cells of its sandy edge, which go
 * missing for a while, and the crumbs that fall from them.
 */
export function planCrumbling(envelope: readonly Cell[], sands: readonly string[]) {
  const random = createRandom(7)
  const taken = new Set(envelope.map(({ column, row }) => `${column},${row}`))
  const edge = envelope.filter(({ column, row, color }) => (
    sands.includes(color) && !(taken.has(`${column + 1},${row}`) && taken.has(`${column},${row + 1}`))
  )).map((cell) => ({ cell, order: random() })).sort((first, second) => first.order - second.order)
    .map(({ cell }, index) => ({ cell, delay: delay(index) }))
  const trajectories = Array.from({ length: TRAJECTORIES }, (): Trajectory => ({
    speed: 0.9 + 3.1 * random(),
    drop: 0.5 + 1.5 * random(),
    gravity: 2.7 + 2.4 * random(),
    sway: random() * Math.PI * 2
  }))
  const crumbs = Array.from({ length: FALLING_CRUMBS }, (_, index) => (
    { cell: edge[index % edge.length].cell, delay: delay(index), trajectory: index % TRAJECTORIES }
  ))
  return { edge, crumbs, trajectories }
}

/**
 * Return how many cells a crumb has moved, some seconds into its fall, and how solid it still is.
 */
export function fallAt({ speed, drop, gravity, sway }: Trajectory, time: number): { x: number, y: number, opacity: number } {
  return {
    x: Math.round(speed * time + 0.4 * (Math.sin(time * 4 + sway) - Math.sin(sway))),
    y: Math.round(drop * time + 0.5 * gravity * time ** 2),
    opacity: time < FALL / 2 ? 1 : time < FALL * 0.75 ? 0.75 : 0.4
  }
}
