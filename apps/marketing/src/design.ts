import { join } from 'node:path'
import { drawEnvelopeScene, SCENE_HEIGHT, SCENE_WIDTH, type EnvelopeSceneName } from '../../website/src/envelopes/envelopeScenes.ts'
import { fileDataUrl, fontStylesheet, marketingRoot, repositoryRoot } from './files.ts'

/**
 * Size of a card, in CSS pixels. It is saved 1.5 times larger, as 2400 × 1350.
 */
export const CARD_SIZE = { width: 1600, height: 900 }

/**
 * Size of the preview GitHub shows for a repository, twice as wide as tall. It is saved as 2400 × 1200.
 */
export const REPOSITORY_SIZE = { width: 1600, height: 800 }

export const COLORS = {
  sky: '#1d4fa8',
  skyLine: '#3f74cf',
  outline: '#0d2a5e',
  sand: '#f2bd52',
  highlight: '#fbdc8c',
  paper: '#ffffff',
  ink: '#16213f'
}

/**
 * Where an element is placed on a card, in CSS pixels.
 */
export interface Placement {
  left: number
  top: number
  width: number
  height?: number
}

/**
 * Turn a placement into inline CSS.
 */
function placementStyle({ left, top, width, height }: Placement): string {
  return `left:${left}px;top:${top}px;width:${width}px;${height === undefined ? '' : `height:${height}px;`}`
}

/**
 * Turn the size a title has on the card into its CSS size: the library draws Redaction at 130%.
 */
function titleSize(size: number): number {
  return size / 1.3
}

const dune = fileDataUrl(join(marketingRoot, 'assets/dune-with-mailbox.png'))

/**
 * Wrap the content of a card in a page with the shared fonts, colors and classes.
 */
export function cardDocument(content: string, size = CARD_SIZE): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><style>
${fontStylesheet('sandpost/redaction-35')}
${fontStylesheet('north-foundry/instrument-sans')}
${fontStylesheet('north-foundry/ibm-plex-mono')}
*{box-sizing:border-box;margin:0}
body{position:relative;width:${size.width}px;height:${size.height}px;overflow:hidden;background:${COLORS.sky};color:#fff;font-family:'Instrument Sans',sans-serif}
.dune{position:absolute;image-rendering:pixelated}
.brand{position:absolute;left:64px;top:44px;display:flex;gap:14px;align-items:center;font:700 ${titleSize(34)}px 'Redaction 35'}
.brand img{height:42px}
h1{position:absolute;left:64px;font-weight:700;font-family:'Redaction 35';letter-spacing:-.013em}
h1 b{color:${COLORS.highlight}}
p{position:absolute;left:68px;font-size:33px;line-height:1.35}
.frame{position:absolute;overflow:hidden;box-shadow:0 0 0 4px ${COLORS.outline},14px 14px 0 4px ${COLORS.outline}}
.frame>img{position:absolute;display:block}
</style><body>${content}</body></html>`
}

/**
 * The Sandpost logo and name, in the top left corner.
 */
export function brand(): string {
  return `<div class="brand"><img src="${fileDataUrl(join(repositoryRoot, 'assets/brand/sandpost-favicon.svg'))}" alt="">Sandpost</div>`
}

/**
 * The envelope of the logo turning to sand, enlarged square by square.
 */
export function logoEnvelope(placement: Placement): string {
  return `<img src="${fileDataUrl(join(repositoryRoot, 'assets/brand/sandpost-logo.svg'))}" alt="" style="position:absolute;${placementStyle(placement)}">`
}

/**
 * The closing pose of one of the envelopes that act out the features on the website, without the wall
 * and the floor behind it.
 */
export function envelopePose(name: EnvelopeSceneName, placement: Placement): string {
  let squares: string[] = []
  const surface = {
    fillStyle: '' as unknown,
    clearRect: () => undefined,
    /**
     * Keep a filled rectangle as an SVG one.
     */
    fillRect(left: number, top: number, width: number, height: number) {
      // The wall and the floor come first, as bands from one side to the other.
      if (width === SCENE_WIDTH) squares = []
      else squares.push(`<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="${String(this.fillStyle)}"/>`)
    }
  }
  drawEnvelopeScene(surface, name, Infinity)
  return `<svg viewBox="0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}" shape-rendering="crispEdges" style="position:absolute;${placementStyle(placement)}">${squares.join('')}</svg>`
}

/**
 * The flat stretch of sand along the bottom edge.
 */
export function flatSand(): string {
  return `<div style="position:absolute;left:0;right:0;bottom:0;height:210px;overflow:hidden"><img class="dune" src="${dune}" alt="" style="left:0;bottom:0;width:3840px"></div>`
}

/**
 * The whole scene behind the card: starry sky, dune and mailbox on the right.
 */
export function mailboxScene(): string {
  return `<img class="dune" src="${dune}" alt="" style="left:0;top:-100px;width:1600px;height:1000px">`
}

/**
 * The large title. Text inside `<b>` takes the yellow highlight; use `<br>` to break lines.
 */
export function title(html: string, { top, size = 104 }: { top: number; size?: number }): string {
  return `<h1 style="top:${top}px;font-size:${titleSize(size)}px;line-height:${size}px">${html}</h1>`
}

/**
 * A short paragraph below the title.
 */
export function paragraph(text: string, { top, width }: { top: number; width: number }): string {
  return `<p style="top:${top}px;width:${width}px">${text}</p>`
}

/**
 * A captured screen with the dark outline and hard shadow. `picture` places the capture inside the
 * frame, to show an enlarged part of it; without it the capture fills the width of the frame.
 */
export function framedScreen(
  source: string,
  placement: Placement,
  picture: { width: number; left: number; top: number } = { width: placement.width, left: 0, top: 0 }
): string {
  // Without a height the capture must stay in the flow, or the frame would collapse.
  const position = placement.height === undefined ? 'position:static;' : ''
  return `<div class="frame" style="${placementStyle(placement)}"><img src="${source}" alt="" style="${position}width:${picture.width}px;left:${picture.left}px;top:${picture.top}px"></div>`
}

/**
 * A white sheet with the airmail stripe, a heading and any content.
 */
export function letterSheet(heading: string, content: string, placement: Placement): string {
  const stripe = `repeating-linear-gradient(115deg,${COLORS.sky} 0 34px,#fff 34px 48px,${COLORS.sand} 48px 82px,#fff 82px 96px)`
  return `<div class="frame" style="${placementStyle(placement)}background:${COLORS.paper};color:${COLORS.ink}"><div style="height:14px;background:${stripe}"></div><div style="padding:22px 30px;font:700 ${titleSize(34)}px 'Redaction 35';border-bottom:3px solid #ece7dc">${heading}</div>${content}</div>`
}

/**
 * A list of names and descriptions separated by thin lines.
 */
export function definitionRows(rows: [name: string, description: string][], placement: Placement): string {
  const lines = rows.map(
    ([name, description]) =>
      `<div style="display:flex;padding:18px 0;border-top:4px solid ${COLORS.skyLine}"><b style="width:230px;color:${COLORS.highlight}">${name}</b>${description}</div>`
  )
  return `<div style="position:absolute;${placementStyle(placement)}font-size:33px;line-height:1.3">${lines.join('')}</div>`
}
