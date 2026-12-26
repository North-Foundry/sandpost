/**
 * The logo beside the name, still and animated, and the browser tab icon. The logo is the envelope of
 * the app icon; the tab icon is a smaller drawing of it, because its cells would blur at 16 pixels.
 */
import { drawEnvelope, envelopeWithGrains, SANDS, toPaths, type Cells } from './artwork.ts'
import {
  FALL, fallAt, GAP, LOOP, planCrumbling, STEPS_PER_SECOND, type Cell, type Trajectory,
} from '../../frontend/src/features/splash/crumble.ts'

/**
 * The size of the still logo in cells.
 */
export const logoSize = { width: 24, height: 16 } as const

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
 * Write a number with at most two decimals.
 */
function short(value: number): string {
  return String(Math.round(value * 100) / 100)
}

/**
 * Write the keyframes of a grain that leaves the paper, falls to the right and fades out.
 */
function fallKeyframes(name: string, trajectory: Trajectory): string {
  let keyframes = ''
  let last = ''
  for (let step = 0; step <= FALL * STEPS_PER_SECOND; step++) {
    const time = step / STEPS_PER_SECOND
    const { x, y, opacity } = fallAt(trajectory, time)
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
  const envelope = drawEnvelope()
  const { edge, crumbs, trajectories } = planCrumbling([...envelope.values()], SANDS)
  const square = (className: string, { column, row, color }: Cell, style: string): string => (
    `    <rect class="${className}" x="${column}" y="${row}" width="1" height="1" fill="${color}" style="${style}"/>\n`
  )
  const loose = new Set(edge.map(({ cell }) => cell))
  const paper: Cells = new Map([...envelope].filter(([, cell]) => !loose.has(cell)))
  const still: Cells = new Map([...envelopeWithGrains()].filter(([position]) => !envelope.has(position)))
  const gaps = edge.map(({ cell, delay }) => square('crumb', cell, `animation-delay: ${short(delay)}s`))
  const grains = crumbs.map(({ cell, delay, trajectory }) => (
    square('grain', cell, `animation-name: grain-${trajectory}; animation-delay: ${short(delay)}s`)
  ))
  const falls = trajectories.map((trajectory, index) => fallKeyframes(`grain-${index}`, trajectory))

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
            ${GAP * 100}%, to { opacity: 1 }
        }
${falls.join('')}    </style>
${toPaths(paper)}${gaps.join('')}${grains.join('')}    <g class="still">
${toPaths(still)}    </g>
`)
}
