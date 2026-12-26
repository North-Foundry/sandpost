import { SANDS } from '../icon/artwork.ts'
import { logoSize } from '../icon/logo.ts'

/**
 * Size of an image in points.
 */
export interface ArtworkSize {
  width: number
  height: number
}

/**
 * Finder window of the macOS disk image. `electron-builder` opens it as large as its background, so
 * the icon positions here and the drawing below must agree.
 */
export const diskImage = {
  width: 660,
  height: 420,
  iconSize: 112,
  application: { x: 170, y: 200 },
  applicationsFolder: { x: 490, y: 200 },
} as const

/**
 * Side image of the Windows installer's first and last page, in the size NSIS expects.
 */
export const installerSidebar: ArtworkSize = { width: 164, height: 314 }

/**
 * Image in the header of the Windows installer's other pages, in the size NSIS expects.
 */
export const installerHeader: ArtworkSize = { width: 150, height: 57 }

/*
 * The light interface: page, header, thin lines, selected message and its accent.
 */
const page = '#eef1f5'
const header = '#e4e8ee'
const divider = '#c3ccd8'
const selection = '#dbe5f5'
const dropTarget = '#e6edf8'
const accent = '#2b51a8'
const strongText = '#8a99ad'
const faintText = '#cbd3dd'
const icon = '#7b8ba0'

/*
 * The logo's sand, from the lit edge to the shadow, and its blues.
 */
const sand = { light: SANDS[0], base: SANDS[1], dark: SANDS[2], shadow: SANDS[3] }
const wornSelection = '#b9d3f6'
const blueGrain = '#5b8fd6'

/**
 * A dune's outline: from each column on, the row where the sand starts.
 */
type DuneOutline = readonly (readonly [column: number, row: number])[]

/**
 * Return a repeatable sequence of numbers from 0 to 1, so the artwork is the same at every build.
 */
function randomSequence(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

/**
 * Wrap a drawing in an SVG document of the given size.
 */
function svgDocument(size: ArtworkSize, content: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size.width} ${size.height}" width="${size.width}" height="${size.height}">${content}</svg>`
}

/**
 * Draw a plain rectangle.
 */
function rectangle(x: number, y: number, width: number, height: number, fill: string): string {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`
}

/**
 * Draw a rounded bar that stands for a line of text.
 */
function textBar(x: number, y: number, width: number, fill: string, height = 6): string {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${height / 2}" fill="${fill}"/>`
}

/**
 * Draw thin lines along an SVG path.
 */
function dividers(path: string): string {
  return `<path d="${path}" fill="none" stroke="${divider}"/>`
}

/**
 * Draw the search field of the interface.
 */
function searchField(x: number, y: number, width: number, height: number): string {
  const middle = y + height / 2
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="4" fill="${page}" stroke="${divider}"/>`
    + `<circle cx="${x + 15}" cy="${middle - 1}" r="4" fill="none" stroke="${icon}" stroke-width="1.4"/>`
    + `<path d="M${x + 18} ${middle + 2}l3 3" stroke="${icon}" stroke-width="1.4"/>`
    + textBar(x + 29, middle - 2.5, width / 3, divider, 5)
}

/**
 * Draw one unread message of the list; `width` is the list's.
 */
function messageRow(top: number, width: number): string {
  return `<circle cx="24" cy="${top + 17}" r="3" fill="${accent}"/>`
    + textBar(38, top + 14, Math.round(width * 0.21), strongText)
    + textBar(38, top + 29, Math.round(width * 0.57), faintText)
    + textBar(width - 52, top + 14, 30, faintText)
}

/**
 * Pixels of the logo's sand, drawn on a grid of square cells.
 */
class SandPainter {
  private readonly cells: string[] = []
  private readonly random: () => number
  private readonly cellSize: number
  private readonly dune: DuneOutline

  /**
   * Start an empty drawing over the given grid and dune.
   */
  constructor(cellSize: number, dune: DuneOutline, seed: number) {
    this.cellSize = cellSize
    this.dune = dune
    this.random = randomSequence(seed)
  }

  /**
   * Return everything drawn so far.
   */
  toString(): string {
    return `<g shape-rendering="crispEdges">${this.cells.join('')}</g>`
  }

  /**
   * Fill one cell.
   */
  private fill(column: number, row: number, color: string): void {
    this.cells.push(rectangle(column * this.cellSize, row * this.cellSize, this.cellSize, this.cellSize, color))
  }

  /**
   * Return the first sandy row of a column.
   */
  private duneTop(column: number): number {
    return this.dune.findLast(([start]) => column >= start)?.[1] ?? Number.POSITIVE_INFINITY
  }

  /**
   * Draw the dune down to the last row, darker on the side away from the light: right of `peak`.
   */
  drawDune(columns: number, rows: number, peak: number): void {
    for (let column = 0; column < columns; column++) {
      const top = this.duneTop(column)
      for (let row = top; row < rows; row++) {
        const depth = row - top
        const even = (column + row) % 2 === 0
        const shaded = depth > 0 && column >= peak && column < peak + 24 && depth < 6 - Math.abs(column - peak - 8) / 4
        if (depth === 0) this.fill(column, row, sand.light)
        else if (shaded) this.fill(column, row, even && depth <= 4 ? sand.shadow : sand.dark)
        else this.fill(column, row, even && depth >= 3 ? sand.dark : sand.base)
      }
    }
  }

  /**
   * Wear away the selected message from its lower right corner, as the logo's envelope does: blue
   * dither, then sand, then the bare page. `right` and `bottom` are the first cells outside it.
   */
  wearCorner(right: number, bottom: number, reach: number): void {
    for (let row = bottom - reach - 12; row < bottom; row++) {
      for (let column = right - Math.ceil(reach * 1.9); column < right; column++) {
        const wear = (column - right) * 0.75 + (row - bottom) + reach + (this.random() - 0.5) * 2.2
        const even = (column + row) % 2 === 0
        if (wear > 9) this.fill(column, row, page)
        else if (wear > 6.5) this.fill(column, row, [page, page, sand.base, sand.dark][Math.floor(this.random() * 4)])
        else if (wear > 3) this.fill(column, row, even ? (wear > 5 ? sand.dark : sand.light) : sand.base)
        else if (wear > 0.5) { if (!even) this.fill(column, row, sand.light) }
        else if (wear > -3 && !even && this.random() < 0.75) this.fill(column, row, wornSelection)
      }
    }
  }

  /**
   * Scatter separate grains between the worn corner and the dune; `allowed` keeps cells free.
   */
  dropGrains(count: number, from: readonly [number, number], to: readonly [number, number], allowed: (column: number, row: number) => boolean): void {
    const taken = new Set<string>()
    for (let attempt = 0; attempt < count * 5 && taken.size < count; attempt++) {
      const progress = this.random()
      const column = Math.round(from[0] + (to[0] - from[0]) * progress + (this.random() - 0.5) * 7)
      const row = Math.round(from[1] + (to[1] - from[1]) * progress + (this.random() - 0.5) * 9)
      const touching = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
        .some(([horizontal, vertical]) => taken.has(`${column + horizontal},${row + vertical}`))
      if (touching || row >= this.duneTop(column) - 1 || !allowed(column, row)) continue
      taken.add(`${column},${row}`)
      this.fill(column, row, taken.size % 5 === 0 ? blueGrain : this.random() < 0.5 ? sand.base : sand.dark)
    }
  }
}

/**
 * Draw the disk image window as a Sandpost mail screen: the app is the selected message, the
 * Applications folder is where it is dropped. Finder adds both icons and their names.
 */
export function diskImageBackground(): string {
  const { width, height, application, applicationsFolder } = diskImage
  const list = width / 2
  const selected = { top: 97, bottom: 311 }

  const interfaceParts = [
    rectangle(0, 0, width, height, page),
    rectangle(0, 0, width, 46, header),
    dividers(`M0 46.5H${width}M${list + 0.5} 46V${height}`),
    searchField(190, 12, 280, 23),
    messageRow(46, list),
    dividers(`M0 96.5H${list}M0 311.5H${list}M0 361.5H${list}`),
    rectangle(0, selected.top, list, selected.bottom - selected.top, selection),
    rectangle(0, selected.top, 3, selected.bottom - selected.top, accent),
    messageRow(selected.bottom, list),
    messageRow(361, list),
    `<rect x="${applicationsFolder.x - 110}" y="${selected.top}" width="220" height="214" rx="10" fill="${dropTarget}" stroke="${accent}" stroke-width="1.8" stroke-dasharray="6 6"/>`,
  ]

  const painter = new SandPainter(5, [
    [0, 77], [9, 76], [24, 77], [40, 76], [50, 75], [57, 74], [62, 72], [66, 70], [70, 68],
    [80, 70], [86, 72], [93, 74], [101, 75], [114, 76], [124, 75],
  ], 23)
  painter.wearCorner(66, 62, 16)
  painter.drawDune(132, 84, 77)
  painter.dropGrains(30, [61, 55], [76, 65], (column, row) => (column >= 66 || row >= 62) && (column <= 74 || row >= 64))

  const arrow = `<path d="M286 ${application.y - 2}H366M355 ${application.y - 13}L366 ${application.y - 2}L355 ${application.y + 9}" fill="none" stroke="${accent}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`
  return svgDocument(diskImage, interfaceParts.join('') + painter.toString() + arrow)
}

/**
 * Place the logo, given as an SVG document, with cells of `cell` pixels, so they stay sharp.
 */
function placedLogo(logo: string, x: number, y: number, cell: number): string {
  return logo.replace('<svg ', `<svg x="${x}" y="${y}" width="${logoSize.width * cell}" height="${logoSize.height * cell}" `)
}

/**
 * Draw the Windows installer's side image: the same mail screen, narrow, with the logo as the message.
 */
export function installerSidebarImage(logo: string): string {
  const { width, height } = installerSidebar
  const interfaceParts = [
    rectangle(0, 0, width, height, page),
    rectangle(0, 0, width, 36, header),
    dividers(`M0 36.5H${width}`),
    searchField(12, 9, 140, 19),
    messageRow(37, width),
    rectangle(0, 84, width, 129, selection),
    rectangle(0, 84, 3, 129, accent),
    dividers(`M0 83.5H${width}M0 213.5H${width}M0 260.5H${width}`),
    messageRow(214, width),
    placedLogo(logo, 40, 118, 4),
  ]
  const painter = new SandPainter(3, [
    [0, 92], [6, 91], [14, 92], [22, 90], [29, 88], [34, 86], [44, 88], [49, 90],
  ], 23)
  painter.drawDune(55, 105, 41)
  return svgDocument(installerSidebar, interfaceParts.join('') + painter.toString())
}

/**
 * Draw the Windows installer's header image: the logo on the header's white.
 */
export function installerHeaderImage(logo: string): string {
  const { width, height } = installerHeader
  return svgDocument(installerHeader, rectangle(0, 0, width, height, '#ffffff') + placedLogo(logo, width - 60, 13, 2))
}
