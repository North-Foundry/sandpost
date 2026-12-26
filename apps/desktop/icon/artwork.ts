/**
 * The macOS app icon: a dithered envelope whose lower right corner crumbles into sand, over a dune.
 * It is drawn on a grid of 32 by 32 cells and split into the layers Icon Composer lights separately.
 */

/**
 * The side of a cell in the 1024 by 1024 canvas.
 */
const CELL_SIZE = 32

/**
 * The canvas position of the envelope's first cell, which the other layers count from.
 */
const ORIGIN = { x: 176, y: 200 }

/**
 * The last column and row of the envelope; both start from zero.
 */
const ENVELOPE = { right: 20, bottom: 13 }

/**
 * Chooses which cells of the envelope turn to sand first.
 */
const SEED = 12

/**
 * The blues of the paper, from the lit flap to the fold.
 */
const BLUES = ['#c9e4ff', '#8cc8ff', '#5b8fd6', '#2f6bc4', '#1b4a92'] as const

/**
 * The sands, from the lit crest to the shaded side.
 */
const SANDS = ['#fadb8a', '#f2bf54', '#e0a336', '#b57d21'] as const

/**
 * The grains in the air as column, row and sand. Those that the envelope or the dune covers are not
 * drawn, so either can change shape without leaving a gap.
 */
const GRAINS = [
  [20, 11, 1], [22, 12, 0], [18, 14, 1], [20, 13, 2], [16, 14, 2], [21, 14, 1], [19, 15, 1],
  [17, 15, 0], [23, 14, 0], [14, 15, 1], [22, 15, 2], [13, 14, 2], [15, 13, 2],
] as const

/**
 * The coloured cells of a layer by position, in drawing order.
 */
type Cells = Map<string, { column: number, row: number, color: string }>

/**
 * Add a coloured cell to a layer.
 */
function paint(cells: Cells, column: number, row: number, color: string): void {
  cells.set(`${column},${row}`, { column, row, color })
}

/**
 * Return the threshold of a cell, between zero and one, in an ordered dither matrix whose side is
 * two to the power of `order`.
 */
function ditherThreshold(column: number, row: number, order: number): number {
  let value = 0
  for (let bit = 0; bit < order; bit++) {
    const columnBit = (column >> bit) & 1
    const rowBit = (row >> bit) & 1
    value = value * 4 + ((columnBit ^ rowBit) * 2 + rowBit)
  }
  return (value + 0.5) / 4 ** order
}

/**
 * Return a repeatable number from zero to one for a cell.
 */
function cellNoise(column: number, row: number): number {
  let mixed = (Math.imul(column, 374761393) + Math.imul(row, 668265263) + Math.imul(SEED, 1274126177)) >>> 0
  mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177) >>> 0
  return ((mixed ^ (mixed >>> 16)) & 0xffff) / 65536
}

/**
 * Rise smoothly from zero to one between two values.
 */
function smoothStep(start: number, end: number, value: number): number {
  const position = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return position * position * (3 - 2 * position)
}

/**
 * Return the blue of a cell of the whole envelope.
 */
function paperColor(column: number, row: number): string {
  const { right, bottom } = ENVELOPE
  const middle = right / 2
  const apex = bottom * 0.62
  const threshold = ditherThreshold(column, row, 2)
  const towardsMiddle = 1 - Math.abs(column - middle) / middle
  const fold = Math.round(apex * towardsMiddle)
  const lowerFold = bottom - (bottom - apex) * towardsMiddle

  if (row === fold || (row === fold + 1 && column > 0 && column < right && column !== middle)) return BLUES[4]
  if (row < fold) return row === 0 || (row === 1 && column % 2 === 1) ? BLUES[0] : BLUES[1]
  if (row > lowerFold) return threshold > 0.32 * (column / right) ? BLUES[2] : BLUES[3]
  if (column < middle) return threshold > 0.15 + 0.5 * row / bottom ? BLUES[1] : BLUES[2]
  return threshold > 0.14 ? BLUES[3] : BLUES[2]
}

/**
 * Draw the envelope: blue paper that turns to sand towards the lower right corner, then to nothing.
 */
function drawEnvelope(): Cells {
  const { right, bottom } = ENVELOPE
  const cells: Cells = new Map()
  for (let row = 0; row <= bottom; row++) {
    for (let column = 0; column <= right; column++) {
      const isCutCorner = (row === 0 && (column === 0 || column === right)) || (row === bottom && column === 0)
      if (isCutCorner) continue
      const wear = 0.46 * column / right + 0.54 * row / bottom
      const resistance = 0.6 * ditherThreshold(column, row, 3) + 0.4 * cellNoise(column, row)
      if (smoothStep(0.80, 0.99, wear) > resistance) continue
      const isSand = smoothStep(0.64, 0.84, wear) > resistance
      const isShaded = column > right / 2 + 4 && ditherThreshold(column, row, 2) > 0.35
      paint(cells, column, row, isSand ? (isShaded ? SANDS[3] : SANDS[2]) : paperColor(column, row))
    }
  }
  return cells
}

/**
 * Return the row of the dune's surface in a column: a high crest at the right, a low one at the left.
 */
function duneSurface(column: number): number {
  return Math.round(19.6 - 3.4 * Math.exp(-(((column - 18.5) / 6) ** 2)) - 1.5 * Math.exp(-(((column - 1) / 5.5) ** 2)))
}

/**
 * Draw the dune: a lit surface over sand that darkens with depth, and a shaded side behind the crest.
 */
function drawDune(): Cells {
  const cells: Cells = new Map()
  for (let column = -6; column < 28; column++) {
    const surface = duneSurface(column)
    for (let row = surface; row < 27; row++) {
      const depth = row - surface
      const threshold = ditherThreshold(column, row, 2)
      const isShaded = column - 18.6 - 0.62 * depth + 1.2 * (threshold - 0.5) * 2 > 0
      const isDark = depth > 5 || threshold < (isShaded ? 0.75 : 0.16 * depth - 0.1)
      paint(cells, column, row, depth === 0 ? SANDS[0] : !isDark ? SANDS[1] : isShaded ? SANDS[3] : SANDS[2])
    }
  }
  return cells
}

/**
 * Draw the grains between the envelope and the dune.
 */
function drawGrains(envelope: Cells, dune: Cells): Cells {
  const cells: Cells = new Map()
  for (const [column, row, sand] of GRAINS) {
    const position = `${column},${row}`
    if (!envelope.has(position) && !dune.has(position)) paint(cells, column, row, SANDS[sand])
  }
  return cells
}

/**
 * Write a layer as an SVG document with one path for each colour, joining neighbouring cells of a row.
 * `frame` is the part of the canvas the document shows.
 */
function toSvg(cells: Cells, frame = { x: 0, y: 0, width: 1024, height: 1024 }): string {
  const colors = new Set([...cells.values()].map(({ color }) => color))
  const paths = [...colors].map((color) => {
    const sorted = [...cells.values()].filter((cell) => cell.color === color).sort((first, second) => first.row - second.row || first.column - second.column)
    let shape = ''
    for (let index = 0, length = 1; index < sorted.length; index += length) {
      const { column, row } = sorted[index]!
      length = 1
      while (sorted[index + length]?.row === row && sorted[index + length]?.column === column + length) length++
      const width = length * CELL_SIZE
      shape += `M${ORIGIN.x + column * CELL_SIZE} ${ORIGIN.y + row * CELL_SIZE}h${width}v${CELL_SIZE}h-${width}z`
    }
    return `    <path fill="${color}" d="${shape}"/>\n`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}" height="${frame.height}" viewBox="${frame.x} ${frame.y} ${frame.width} ${frame.height}">\n${paths.join('')}</svg>\n`
}

/**
 * Describe a group of layers to Icon Composer. Glass layers catch the light of the system.
 */
function layerGroup(name: string, shadowOpacity: number, layers: readonly { name: string, glass: boolean }[]): object {
  return {
    name,
    layers: layers.map((layer) => ({ 'image-name': `${layer.name}.svg`, name: layer.name, glass: layer.glass })),
    shadow: { kind: 'neutral', opacity: shadowOpacity },
    translucency: { enabled: false, value: 0.5 },
  }
}

/**
 * Return every file of the `Sandpost.icon` document by its path inside it.
 */
export function appIconFiles(): Record<string, string> {
  const envelope = drawEnvelope()
  const dune = drawDune()
  const description = {
    fill: { 'linear-gradient': ['srgb:0.114,0.310,0.659,1', 'srgb:0.055,0.106,0.216,1'] },
    groups: [
      layerGroup('Envelope', 0.5, [{ name: 'envelope', glass: true }]),
      layerGroup('Sand', 0.4, [{ name: 'grains', glass: false }, { name: 'dune', glass: true }]),
    ],
    'supported-platforms': { squares: ['macOS'] },
  }
  return {
    'Assets/envelope.svg': toSvg(envelope),
    'Assets/grains.svg': toSvg(drawGrains(envelope, dune)),
    'Assets/dune.svg': toSvg(dune),
    'icon.json': JSON.stringify(description, null, 2),
  }
}

/**
 * Return the logo that stands beside the name: the envelope of the icon and its grains, without the
 * dune, on a transparent ground of 24 by 16 cells.
 */
export function logoSvg(): string {
  const envelope = drawEnvelope()
  const cells: Cells = new Map([...envelope, ...drawGrains(envelope, new Map())])
  return toSvg(cells, { ...ORIGIN, width: 24 * CELL_SIZE, height: 16 * CELL_SIZE })
}
