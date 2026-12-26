/**
 * The logo beside the name, still and animated, and the browser tab icon. The logo is the envelope of
 * the app icon; the tab icon is a smaller drawing of it, because its cells would blur at 16 pixels.
 */
import { drawEnvelope, envelopeWithGrains, SANDS, toPaths, type Cells } from './artwork.ts'

/**
 * The size of the still logo in cells.
 */
export const logoSize = { width: 24, height: 16 } as const

/**
 * Seconds after which the animation starts again, and how long a grain of it falls.
 */
const LOOP = 4.8
const FALL = 1.7

/**
 * Steps in a second of a grain's fall: it moves from cell to cell, never between them.
 */
const STEPS_PER_SECOND = 14

/**
 * How many grains fall in a loop, and how many different ways they fall.
 */
const FALLING_GRAINS = 54
const TRAJECTORIES = 24

/**
 * The tab icon on 16 by 16 cells. Digits are blues and letters sands, both from light to dark.
 */
const FAVICON_ROWS = [
  '................',
  '.000000000000...',
  '14010101010143..',
  '14411111111443..',
  '21441111114433..',
  '12144111144333..',
  '21214411443333..',
  '1212144443333c..',
  '2121224433ccdd..',
  '121222222cccd.b.',
  '22222222cccd....',
  '.222222cccd.c...',
  '...........b..b.',
  '.........b..a...',
  '................',
  '................',
] as const

/**
 * The colours of the tab icon by the character that stands for them.
 */
const FAVICON_COLORS: Record<string, string> = {
  0: '#c9e4ff', 1: '#8cc8ff', 2: '#5b8fd6', 3: '#2f6bc4', 4: '#1b4a92',
  a: SANDS[0], b: SANDS[1], c: SANDS[2], d: SANDS[3],
}

/**
 * Open an SVG document measured in cells.
 */
function svgDocument(width: number, height: number, content: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges" role="img" aria-label="Sandpost">\n${content}</svg>\n`
}

/**
 * Return the still logo.
 */
export function logoSvg(): string {
  return svgDocument(logoSize.width, logoSize.height, toPaths(envelopeWithGrains()))
}

/**
 * Return the browser tab icon.
 */
export function faviconSvg(): string {
  const cells: Cells = new Map()
  FAVICON_ROWS.forEach((line, row) => [...line].forEach((character, column) => {
    const color = FAVICON_COLORS[character]
    if (color) cells.set(`${column},${row}`, { column, row, color })
  }))
  return svgDocument(16, 16, toPaths(cells))
}

/**
 * Return a generator of repeatable numbers from zero to one, so the logo is the same every time.
 */
function createRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

/**
 * Write a number with at most two decimals.
 */
function short(value: number): string {
  return String(Math.round(value * 100) / 100)
}

/**
 * Write the keyframes of a grain that leaves the paper, falls to the right and fades out.
 */
function fallKeyframes(name: string, random: () => number): string {
  const speed = 0.9 + 3.1 * random()
  const drop = 0.5 + 1.5 * random()
  const gravity = 2.7 + 2.4 * random()
  const sway = random() * Math.PI * 2
  let keyframes = ''
  let last = ''
  for (let step = 0; step <= FALL * STEPS_PER_SECOND; step++) {
    const time = step / STEPS_PER_SECOND
    const x = Math.round(speed * time + 0.4 * (Math.sin(time * 4 + sway) - Math.sin(sway)))
    const y = Math.round(drop * time + 0.5 * gravity * time ** 2)
    const opacity = time < FALL / 2 ? 1 : time < FALL * 0.75 ? 0.75 : 0.4
    const state = `opacity: ${opacity}; transform: translate(${x}px, ${y}px)`
    if (state !== last) keyframes += `            ${short(time / LOOP * 100)}% { ${state} }\n`
    last = state
  }
  return `        @keyframes ${name} {\n${keyframes}            ${short(FALL / LOOP * 100)}%, to { opacity: 0 }\n        }\n`
}

/**
 * Return the logo of the app, whose worn corner keeps crumbling. With reduced motion it is the still logo.
 */
export function animatedLogoSvg(): string {
  const random = createRandom(7)
  const envelope = drawEnvelope()
  const isFree = (column: number, row: number): boolean => !envelope.has(`${column},${row}`)
  const sands: readonly string[] = SANDS
  const edge = [...envelope].filter(([, { column, row, color }]) => (
    sands.includes(color) && (isFree(column + 1, row) || isFree(column, row + 1))
  )).map(([position, cell]) => ({ position, cell, order: random() })).sort((first, second) => first.order - second.order)

  // Start times are spread over the loop in an order that keeps neighbours apart.
  const delay = (index: number): string => `animation-delay: ${short((index * 29 % FALLING_GRAINS) / FALLING_GRAINS * LOOP - LOOP)}s`
  const square = (className: string, { cell }: typeof edge[number], style: string): string => (
    `    <rect class="${className}" x="${cell.column}" y="${cell.row}" width="1" height="1" fill="${cell.color}" style="${style}"/>\n`
  )
  const paper: Cells = new Map([...envelope].filter(([position]) => !edge.some((loose) => loose.position === position)))
  const still: Cells = new Map([...envelopeWithGrains()].filter(([position]) => !envelope.has(position)))
  const crumbs = edge.map((loose, index) => square('crumb', loose, delay(index)))
  const grains = Array.from({ length: FALLING_GRAINS }, (_, index) => (
    square('grain', edge[index % edge.length]!, `animation-name: grain-${index % TRAJECTORIES}; ${delay(index)}`)
  ))
  const falls = Array.from({ length: TRAJECTORIES }, (_, index) => fallKeyframes(`grain-${index}`, random))

  return svgDocument(26, 22, `    <style>
        .crumb, .grain { animation: ${LOOP}s step-end infinite }
        .crumb { animation-name: crumb }
        .grain { opacity: 0 }
        .still { display: none }
        @media (prefers-reduced-motion: reduce) {
            .crumb { animation: none }
            .grain { display: none }
            .still { display: inline }
        }
        @keyframes crumb {
            0% { opacity: 0 }
            26%, to { opacity: 1 }
        }
${falls.join('')}    </style>
${toPaths(paper)}${crumbs.join('')}${grains.join('')}    <g class="still">
${toPaths(still)}    </g>
`)
}
