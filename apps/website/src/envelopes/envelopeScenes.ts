/**
 * The small pictures of the feature list, drawn square by square on a coarse grid. In each one
 * an envelope acts out its feature and ends in a pose that still explains it.
 */

/**
 * Size of every picture, in squares.
 */
export const SCENE_WIDTH = 56
export const SCENE_HEIGHT = 40

/**
 * The names of the pictures.
 */
export type EnvelopeSceneName =
  | 'capture' | 'team' | 'search' | 'share'
  | 'compatibility' | 'links' | 'spam' | 'personas'
  | 'imap' | 'api' | 'agents' | 'relay'

/**
 * The part of a canvas context the pictures need, so tests can draw without a browser.
 */
export interface Surface {
  fillStyle: unknown
  fillRect(left: number, top: number, width: number, height: number): void
  clearRect(left: number, top: number, width: number, height: number): void
}

/**
 * One picture as a function of the seconds since it began.
 */
export interface EnvelopeScene {
  /**
   * Seconds until the closing pose.
   */
  length: number
  draw(pen: Pen, time: number): void
}

const NIGHT = '#0e1b37'
const NAVY = '#183670'
const INK = '#1b4a92'
const BLUE = '#2f6bc4'
const STEEL = '#5b8fd6'
const CORNFLOWER = '#74abea'
const AZURE = '#8cc8ff'
const SKY = '#c9e4ff'
const WHITE = '#ffffff'
const GOLD = '#f2bf54'
const GOLD_LIGHT = '#fadb8a'
const GOLD_MEDIUM = '#e0a336'
const GOLD_DEEP = '#b57d21'
const GOLD_PALE = '#fff0c4'
const GOLD_BROWN = '#c98d2a'
const GOLD_DARK = '#7a5417'
const RED = '#c5341f'

/**
 * The dots on the envelope's faces: each is close to the colour of its face.
 */
const FLAP_DOT = '#abd6ff'
const LEFT_DOT = '#6097dc'
const RIGHT_DOT = '#437dcf'

/**
 * The colours of a found envelope, by the ordinary colour each one replaces.
 */
const GILDED: Record<string, string> = {
  [SKY]: GOLD_PALE,
  [AZURE]: GOLD_LIGHT,
  [CORNFLOWER]: GOLD,
  [STEEL]: GOLD_MEDIUM,
  [BLUE]: GOLD_BROWN,
  [INK]: GOLD_DARK,
  [FLAP_DOT]: '#fde7b0',
  [LEFT_DOT]: '#e9b246',
  [RIGHT_DOT]: '#d59a35',
}

/**
 * Progress from zero to one between two moments.
 */
function progress(time: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (time - from) / (to - from)))
}

/**
 * Slow a movement down towards its end.
 */
function easeOut(value: number): number {
  return 1 - (1 - value) ** 3
}

/**
 * The value at a fraction of the way between two others.
 */
function mix(from: number, to: number, fraction: number): number {
  return from + (to - from) * fraction
}

/**
 * Fall to one, bounce back once and settle a little below, near 1.2.
 */
function bounce(value: number): number {
  const strength = 7.5625
  const span = 2.75
  if (value < 1 / span) return strength * value * value
  if (value < 2 / span) return strength * (value - 1.5 / span) ** 2 + 0.75
  return strength * (value - 2.25 / span) ** 2 + 0.9375
}

/**
 * How far a fold has come from its corner, in whole squares, at a point across the envelope. Its slope
 * is the simple fraction closest to the envelope's shape, so that the steps repeat evenly.
 */
function foldDepth(across: number, width: number, height: number): number {
  const wanted = height * 0.55 / (width / 2)
  const slope = [1 / 2, 2 / 3, 1].reduce((best, next) => (Math.abs(next - wanted) < Math.abs(best - wanted) ? next : best))
  return Math.floor(Math.min(across, width - across) * slope + 0.001)
}

/**
 * Whether a square of a side is a dot: every other square along the outer edge, one in four a little
 * further in and none beyond. `inward` goes from zero at the edge to one at the middle.
 */
function isDot(column: number, row: number, inward: number): boolean {
  if (inward < 0.2) return (column + row) % 2 === 0
  return inward < 0.5 && column % 2 === 0 && row % 2 === 0
}

/**
 * Colour of a closed envelope at a point of its face, in the blues of the app's icon. The light comes
 * from the left: a bright flap with a pale upper edge and a dark V, then the left side, the lower face
 * and the right side, each darker than the one before. A little dithering, as in the icon, follows the
 * squares of the grid at `column` and `row`.
 */
function envelopeColor(across: number, down: number, width: number, height: number, column: number, row: number): string {
  const depth = foldDepth(across, width, height)
  const line = Math.floor(down)
  if (line === depth || line === depth + 1) return INK
  if (line < depth) return line === 0 ? SKY : line === 1 && column % 2 === 0 ? FLAP_DOT : AZURE
  if (line >= Math.ceil(height) - 1 - depth) return STEEL
  const dot = isDot(column, row, Math.min(across, width - across) / (width / 2))
  if (across < width / 2) return dot ? LEFT_DOT : CORNFLOWER
  return dot ? RIGHT_DOT : BLUE
}

/**
 * Height of the sand below a column of the picture.
 */
function duneTop(column: number): number {
  return 30 - 3 * Math.exp(-(((column - 33) / 12) ** 2)) + 1.2 * Math.sin(column * 0.22)
}

/**
 * Draws the things the pictures share on the grid of one surface.
 */
class Pen {
  readonly #surface: Surface

  /**
   * Draw on a surface whose units are the squares of the grid.
   */
  constructor(surface: Surface) {
    this.#surface = surface
  }

  /**
   * Fill a rectangle, snapped to the grid.
   */
  box(left: number, top: number, width: number, height: number, color: string): void {
    this.#surface.fillStyle = color
    this.#surface.fillRect(Math.round(left), Math.round(top), Math.round(width), Math.round(height))
  }

  /**
   * Draw rows of characters, one square each. Characters without a colour stay transparent.
   */
  rows(left: number, top: number, rows: readonly string[], colors: Record<string, string>, size = 1): void {
    rows.forEach((row, rowIndex) => [...row].forEach((character, columnIndex) => {
      const color = colors[character]
      if (color) this.box(left + columnIndex * size, top + rowIndex * size, size, size, color)
    }))
  }

  /**
   * Fill the picture with the back of a compartment, dithered darker towards the top.
   */
  background(): void {
    this.#surface.clearRect(0, 0, SCENE_WIDTH, SCENE_HEIGHT)
    for (let row = 0; row < SCENE_HEIGHT; row++) {
      for (let column = 0; column < SCENE_WIDTH; column++) {
        const dark = row < 5 || (row < 12 && (row + column) % 2 === 1) || (row < 17 && column % 2 === 1 && row % 2 === 1)
        this.box(column, row, 1, 1, dark ? NIGHT : NAVY)
      }
    }
  }

  /**
   * Draw the board most envelopes stand on.
   */
  floor(): void {
    this.box(0, 36, SCENE_WIDTH, 4, BLUE)
    this.box(0, 36, SCENE_WIDTH, 1, STEEL)
  }

  /**
   * Draw the sand, darker with depth.
   */
  sand(): void {
    for (let column = 0; column < SCENE_WIDTH; column++) {
      const top = duneTop(column)
      for (let row = Math.round(top); row < SCENE_HEIGHT; row++) {
        const depth = (row - top) / 9
        const threshold = ((column * 2 + row * 3) % 5) / 5
        this.box(column, row, 1, 1, depth < 0.12 ? GOLD_LIGHT : depth > threshold ? GOLD_MEDIUM : GOLD)
      }
    }
  }

  /**
   * Draw a closed envelope around its centre, turned by an angle in radians.
   */
  envelope(centerX: number, centerY: number, width: number, height: number, angle = 0, gilded = false): void {
    const cosine = Math.cos(angle)
    const sine = Math.sin(angle)
    const reach = Math.ceil(Math.hypot(width, height) / 2)
    for (let row = Math.floor(centerY - reach); row <= centerY + reach; row++) {
      for (let column = Math.floor(centerX - reach); column <= centerX + reach; column++) {
        const distanceX = column + 0.5 - centerX
        const distanceY = row + 0.5 - centerY
        const across = distanceX * cosine + distanceY * sine + width / 2
        const down = -distanceX * sine + distanceY * cosine + height / 2
        if (across < 0 || down < 0 || across >= width || down >= height) continue
        // Dots move with a level envelope; on a turned one they keep to the grid, or they would break up.
        const [dotColumn, dotRow] = angle ? [column, row] : [Math.floor(across), Math.floor(down)]
        const color = envelopeColor(across, down, width, height, dotColumn, dotRow)
        this.box(column, row, 1, 1, gilded ? GILDED[color] ?? color : color)
      }
    }
  }

  /**
   * Draw an envelope whose flap lifts, from zero to one, and whose letter rises by some squares.
   */
  openEnvelope(
    centerX: number,
    top: number,
    width: number,
    height: number,
    opening: number,
    rise: number,
    drawLetter: (left: number, top: number, width: number) => void,
  ): void {
    if (opening <= 0) {
      this.envelope(centerX, top + height / 2, width, height)
      return
    }
    const left = Math.round(centerX - width / 2)
    const flapHeight = Math.round(height * 0.6 * opening)
    for (let row = 0; row < flapHeight; row++) {
      const half = width / 2 * (1 - row / (height * 0.6))
      this.box(centerX - half, top - 1 - row, half * 2, 1, STEEL)
    }
    this.box(left, top, width, height, NAVY)
    if (rise > 0) {
      const letterTop = Math.round(top + 3 - rise)
      this.box(left + 3, letterTop, width - 6, top + height - letterTop - 1, WHITE)
      drawLetter(left + 3, letterTop, width - 6)
    }
    for (let down = 0; down < height; down++) {
      for (let across = 0; across < width; across++) {
        if (down < foldDepth(across + 0.5, width, height)) continue
        this.box(left + across, top + down, 1, 1, envelopeColor(across + 0.5, down + 0.5, width, height, across, down))
      }
    }
  }
}

const KEY = ['......ccc', '......c.c', 'ccccccc.c', 'c.c...c.c', '......ccc']
const CHECK_MARK = ['......c', '.....cc', 'c...cc.', 'cc.cc..', '.ccc...', '..c....']
const CROSS = ['c...c', 'cc.cc', '.ccc.', '.ccc.', 'cc.cc', 'c...c']
const DIGIT_FOUR = ['c.c', 'c.c', 'ccc', '..c', '..c']
const DIGIT_ZERO = ['ccc', 'c.c', 'c.c', 'c.c', 'ccc']
const LINK = ['ccc.ccc', 'c.ccc.c', 'ccc.ccc']
const POINTER = ['cc.....', 'cwc....', 'cwwc...', 'cwwwc..', 'cwwwwc.', 'cwwccc.', 'ccwc...', '..cc...']
const OPENING_BRACE = ['..cc', '.cc.', '.cc.', '.cc.', 'cc..', '.cc.', '.cc.', '.cc.', '..cc']
const CLOSING_BRACE = ['cc..', '.cc.', '.cc.', '.cc.', '..cc', '.cc.', '.cc.', '.cc.', 'cc..']

/**
 * The envelopes a search looks through: centre and angle.
 */
const HEAP = [[8, 32, 0.2], [21, 33, -0.1], [35, 33, 0.12], [48, 32, -0.25], [14, 26, -0.3], [42, 26, 0.2]] as const

/**
 * The pictures by name.
 */
export const envelopeScenes: Record<EnvelopeSceneName, EnvelopeScene> = {
  capture: {
    length: 1.9,
    /**
     * An envelope takes off and lands stuck in the sand.
     */
    draw(pen, time) {
      const flight = progress(time, 0.1, 1)
      const landing = progress(time, 1, 1.5)
      const flying = flight < 1
      const wobble = Math.sin(landing * 14) * 0.12 * (1 - landing)
      const height = flying ? 24 - Math.sin(flight * Math.PI * 0.86) * 17 : mix(17, 20, easeOut(landing))
      pen.envelope(mix(-14, 33, flight), height, 30, 20, flying ? mix(-0.5, 0.3, flight) : 0.24 + wobble)
      pen.sand()
      const splash = progress(time, 1, 1.7)
      if (splash <= 0 || splash >= 1) return
      for (let grain = 0; grain < 16; grain++) {
        const angle = -0.3 - grain / 16 * 2.5
        const speed = 13 + (grain * 7) % 9
        const size = 1 + grain % 2
        pen.box(
          33 + Math.cos(angle) * speed * splash,
          28 + Math.sin(angle) * speed * splash + 26 * splash * splash,
          size,
          size,
          grain % 3 ? GOLD : GOLD_LIGHT,
        )
      }
    },
  },
  team: {
    length: 3.1,
    /**
     * The wrong key is turned away; the right one opens the lock and the envelope.
     */
    draw(pen, time) {
      pen.floor()
      const wrongKey = progress(time, 0.2, 0.6) * (1 - progress(time, 0.8, 1.15))
      const rightKey = easeOut(progress(time, 1.2, 1.7))
      const opening = progress(time, 2, 2.4)
      const shake = time > 0.6 && time < 0.95 ? Math.round(Math.sin(time * 45)) : 0
      pen.openEnvelope(22 + shake, 18, 30, 18, opening, easeOut(progress(time, 2.3, 2.9)) * 13, (left, top, width) => {
        pen.box(left + 3, top + 3, 6, 5, BLUE)
        pen.box(left + 11, top + 4, width - 14, 1, AZURE)
        pen.box(left + 11, top + 6, width - 17, 1, AZURE)
      })
      const lockTop = opening ? 27 : 26
      const lockColor = opening ? GOLD : RED
      pen.box(19 + shake, lockTop, 7, 7, lockColor)
      pen.box(20 + shake, lockTop - 1, 5, 9, lockColor)
      pen.box(22 + shake, lockTop + 2, 1, 3, NIGHT)
      if (wrongKey > 0) pen.rows(mix(58, 27, wrongKey), lockTop + 1, KEY, { c: STEEL })
      if (rightKey > 0) pen.rows(mix(58, 26, rightKey), lockTop + 1, KEY, { c: GOLD })
    },
  },
  search: {
    length: 2.8,
    /**
     * A lens sweeps over a heap and lifts out the envelope it was looking for.
     */
    draw(pen, time) {
      pen.floor()
      const lift = easeOut(progress(time, 1.7, 2.3))
      pen.envelope(29, mix(28, 14, lift), mix(16, 22, lift), mix(10, 14, lift), 0, time > 1.6)
      for (const [centerX, centerY, angle] of HEAP) pen.envelope(centerX, centerY, 16, 10, angle)
      const sweep = progress(time, 0.1, 1.5)
      const sweeping = time < 1.5
      const lensX = sweeping ? 28 + Math.cos(sweep * Math.PI * 2.5 + Math.PI / 2) * 19 * (1 - sweep * 0.6) : 29
      const lensY = sweeping ? mix(10, 25, sweep) : mix(25, 14, lift)
      for (let step = 0; step < 90; step++) {
        const cosine = Math.cos(step / 90 * 6.283)
        const sine = Math.sin(step / 90 * 6.283)
        pen.box(lensX + cosine * 14 * 0.98, lensY + sine * 11.5, 1, 1, GOLD)
        pen.box(lensX + cosine * 13, lensY + sine * 10.5, 1, 1, GOLD_DEEP)
      }
      for (let step = 0; step < 8; step++) pen.box(lensX + 9 + step, lensY + 9 + step, 3, 2, step < 1 ? GOLD_DEEP : GOLD)
    },
  },
  share: {
    length: 2.6,
    /**
     * An address is typed into a browser, which then receives the letter.
     */
    draw(pen, time) {
      pen.floor()
      const grown = easeOut(progress(time, 0.1, 0.5))
      const height = mix(4, 30, grown)
      const top = 36 - height
      pen.box(6, top, 44, height, STEEL)
      pen.box(7, top + 1, 42, height - 1, NIGHT)
      if (grown < 1) return
      for (const [index, color] of [RED, GOLD, AZURE].entries()) pen.box(9 + index * 3, 9, 2, 2, color)
      pen.box(19, 8, 28, 5, WHITE)
      pen.rows(20, 9, LINK, { c: BLUE })
      pen.box(29, 10, 16 * progress(time, 0.6, 1.3), 1, GOLD_MEDIUM)
      const arrival = Math.min(1, bounce(progress(time, 1.4, 2.2)))
      if (time > 1.4) {
        pen.openEnvelope(28, mix(-14, 24, arrival), 28, 12, progress(time, 2, 2.2), easeOut(progress(time, 2.15, 2.5)) * 9, (left, letterTop, width) => {
          pen.box(left + 2, letterTop + 2, 5, 4, BLUE)
          pen.box(left + 9, letterTop + 2, width - 11, 1, STEEL)
          pen.box(left + 9, letterTop + 4, width - 14, 1, STEEL)
        })
      }
    },
  },
  compatibility: {
    length: 2.7,
    /**
     * One message opens in two email clients: one shows it well, in the other its parts fall apart.
     */
    draw(pen, time) {
      pen.floor()
      const split = easeOut(progress(time, 1, 1.5))
      const fall = bounce(progress(time, 1.5, 2.3))
      const top = mix(38, 6, easeOut(progress(time, 0.2, 0.9)))
      const good = mix(18, 6, split)
      const broken = mix(18, 31, split)
      pen.box(broken, top, 19, 26, WHITE)
      pen.box(broken + 2 + fall * 5, top + 2 + fall, 15, 5, BLUE)
      pen.box(broken + 2 - fall, top + 9 + fall * 6, 15, 1, STEEL)
      pen.box(broken + 2 + fall * 3, top + 11 + fall * 2, 15 - fall * 4, 1, STEEL)
      pen.box(broken + 2 + fall * 4, top + 18 + fall * 3, 9, 4, GOLD_MEDIUM)
      pen.box(good, top, 19, 26, WHITE)
      pen.box(good + 2, top + 2, 15, 5, BLUE)
      pen.box(good + 2, top + 9, 15, 1, STEEL)
      pen.box(good + 2, top + 11, 15, 1, STEEL)
      pen.box(good + 2, top + 13, 10, 1, STEEL)
      pen.box(good + 5, top + 18, 9, 4, GOLD_MEDIUM)
      if (time > 2) {
        pen.box(good + 12, top + 21, 11, 10, NAVY)
        pen.rows(good + 14, top + 23, CHECK_MARK, { c: GOLD })
        pen.box(broken + 12, top + 21, 11, 10, RED)
        pen.rows(broken + 15, top + 23, CROSS, { c: WHITE })
      }
      pen.floor()
    },
  },
  links: {
    length: 1.9,
    /**
     * A stamp comes down and leaves its verdict on the envelope.
     */
    draw(pen, time) {
      pen.floor()
      const jolt = time > 0.7 && time < 0.85 ? 1 : 0
      pen.envelope(28, 23 + jolt, 42, 26)
      if (time > 0.7) {
        pen.box(13, 16 + jolt, 30, 15, RED)
        pen.box(14, 17 + jolt, 28, 13, WHITE)
        ;[DIGIT_FOUR, DIGIT_ZERO, DIGIT_FOUR].forEach((digit, index) => pen.rows(16 + index * 8.5, 19 + jolt, digit, { c: RED }, 2))
        pen.box(17, 16, 2, 1, WHITE)
        pen.box(36, 30, 3, 1, WHITE)
        pen.box(42, 22, 1, 2, WHITE)
      }
      const stampTop = time < 0.95
        ? mix(-22, 12, progress(time, 0.35, 0.7) ** 2)
        : mix(12, -26, easeOut(progress(time, 0.95, 1.5)))
      pen.box(24, stampTop - 14, 8, 9, GOLD_MEDIUM)
      pen.box(26, stampTop - 16, 4, 3, GOLD)
      pen.box(15, stampTop - 5, 26, 5, GOLD_DEEP)
      pen.box(13, stampTop, 30, 4, NIGHT)
      pen.box(13, stampTop + 3, 30, 1, RED)
    },
  },
  spam: {
    length: 3,
    /**
     * A scanner uncovers a masked envelope while its spam score climbs into the red.
     */
    draw(pen, time) {
      pen.floor()
      const scan = progress(time, 0.4, 1.5)
      const beam = mix(12, 36, scan)
      const jolt = time > 1.5 && time < 1.9 ? Math.round(Math.sin(time * 50)) : 0
      pen.envelope(20 + jolt, 26, 32, 20)
      if (beam > 23) pen.box(4 + jolt, 21, 32, Math.min(8, beam - 21), NIGHT)
      if (beam > 29) {
        const gaze = time < 2 ? 1 : time < 2.4 ? 0 : 2
        for (const eye of [11, 24]) {
          pen.box(eye + jolt, 23, 6, 4, WHITE)
          pen.box(eye + 1 + gaze + jolt, 24, 2, 3, NIGHT)
        }
      }
      if (scan > 0 && scan < 1) {
        pen.box(1, beam, 38, 1, GOLD_LIGHT)
        pen.box(1, beam + 1, 38, 1, GOLD)
      }
      pen.box(43, 4, 9, 32, STEEL)
      pen.box(44, 5, 7, 30, NIGHT)
      const lit = Math.round(scan * 7)
      for (let level = 0; level < 7; level++) {
        const color = level > 4 ? RED : level > 2 ? GOLD : AZURE
        pen.box(45, 31 - level * 4, 5, 3, level < lit ? color : NAVY)
      }
    },
  },
  personas: {
    length: 3,
    /**
     * An envelope wakes up, opens itself, reads its letter and clicks the button.
     */
    draw(pen, time) {
      pen.floor()
      const hop = time < 0.9 ? Math.abs(Math.sin(progress(time, 0.4, 0.9) * Math.PI)) * 4 : 0
      const top = 18 - Math.round(hop)
      const rise = easeOut(progress(time, 1.7, 2.2)) * 15
      pen.openEnvelope(28, top, 32, 16, progress(time, 1.4, 1.75), rise, (left, letterTop, width) => {
        pen.box(left + 3, letterTop + 2, width - 6, 1, STEEL)
        pen.box(left + 3, letterTop + 4, width - 12, 1, STEEL)
        pen.box(left + 6, letterTop + 7, width - 12, 5, time > 2.5 ? GOLD_MEDIUM : BLUE)
      })
      if (time > 0.4) {
        const blinking = (time > 1.05 && time < 1.17) || (time > 2.75 && time < 2.85)
        const gaze = time > 1.8 ? -1 : 1
        for (const eye of [20, 30]) {
          pen.box(eye - 1, top + 6, 8, 7, NAVY)
          if (blinking) continue
          pen.box(eye, top + 7, 6, 5, WHITE)
          pen.box(eye + 2, top + 8 + gaze, 3, 3, NIGHT)
        }
        for (const leg of [20, 33]) pen.box(leg, top + 16, 3, 20 - top, STEEL)
      }
      if (time <= 2.1) return
      const approach = easeOut(progress(time, 2.1, 2.5))
      pen.rows(mix(56, 33, approach), mix(2, 13, approach), POINTER, { c: NIGHT, w: WHITE })
    },
  },
  imap: {
    length: 1.9,
    /**
     * An envelope slides into another mailbox, whose flag goes up.
     */
    draw(pen, time) {
      pen.floor()
      pen.box(37, 28, 5, 8, GOLD_DEEP)
      pen.box(27, 11, 26, 18, BLUE)
      pen.box(29, 9, 22, 2, BLUE)
      pen.box(31, 8, 18, 1, STEEL)
      pen.box(29, 9, 22, 1, STEEL)
      pen.box(27, 13, 9, 15, NIGHT)
      pen.box(28, 11, 7, 2, NIGHT)
      pen.envelope(mix(-14, 26, easeOut(progress(time, 0.2, 1.1))), 21, 22, 13)
      pen.box(33, 11, 20, 18, BLUE)
      pen.box(33, 11, 1, 18, STEEL)
      pen.box(27, 28, 26, 1, NAVY)
      const flag = progress(time, 1.2, 1.5)
      if (flag > 0.5) {
        pen.box(46, 4, 2, 14, GOLD)
        pen.box(46, Math.round(mix(17, 3, flag)), 8, 5, GOLD)
      } else {
        pen.box(46, 17, 2, 2, GOLD)
        pen.box(38, 17, 9, 2, GOLD)
      }
    },
  },
  api: {
    length: 2.6,
    /**
     * The letter that comes out holds data, written line by line.
     */
    draw(pen, time) {
      pen.floor()
      const rise = easeOut(progress(time, 0.5, 1.2)) * 24
      pen.openEnvelope(28, 26, 36, 11, progress(time, 0.2, 0.5), rise, (left, top) => {
        if (time > 1.2) pen.rows(left + 3, top + 3, OPENING_BRACE, { c: BLUE }, 1.5)
        const written = progress(time, 1.3, 2.1)
        if (written > 0) pen.box(left + 11, top + 4, 4, 2, GOLD_MEDIUM)
        if (written > 0.2) pen.box(left + 16, top + 4, 4, 2, STEEL)
        if (written > 0.35) pen.box(left + 11, top + 9, 3, 2, GOLD_MEDIUM)
        if (written > 0.5) pen.box(left + 15, top + 9, 5, 2, STEEL)
        if (written > 0.7) pen.box(left + 11, top + 14, 5, 2, GOLD_MEDIUM)
        if (written > 0.9) pen.box(left + 17, top + 14, 2, 2, STEEL)
        if (time > 2.1) pen.rows(left + 22, top + 3, CLOSING_BRACE, { c: BLUE }, 1.5)
      })
    },
  },
  agents: {
    length: 2.6,
    /**
     * A cable grows from the envelope to a robot, which wakes up and has something to say.
     */
    draw(pen, time) {
      pen.floor()
      pen.envelope(13, 28, 22, 15)
      const reach = progress(time, 0.3, 1.1)
      const awake = time > 1.3
      const hop = Math.round(Math.sin(progress(time, 1.3, 1.6) * Math.PI) * 2)
      for (let step = 0; step < 15 * reach; step++) {
        pen.box(23 + step, 31 + Math.round(Math.sin(step / 14 * Math.PI) * 3), 1, 2, GOLD)
      }
      pen.box(42, 13 - hop, 2, 5, STEEL)
      pen.box(41, 11 - hop, 4, 3, awake ? GOLD : NAVY)
      pen.box(34, 18 - hop, 18, 13, STEEL)
      pen.box(35, 19 - hop, 16, 11, BLUE)
      pen.box(36, 21 - hop, 14, 6, NIGHT)
      for (const eye of [38, 45]) {
        const blinking = time > 2.2 && time < 2.32
        pen.box(eye, (awake && !blinking ? 22 : 24) - hop, 3, awake && !blinking ? 4 : 1, awake ? GOLD_LIGHT : STEEL)
      }
      pen.box(37, 31 - hop, 12, 5 + hop, STEEL)
      if (reach >= 1) pen.box(36, 30, 4, 4, GOLD_DEEP)
      if (time < 1.7) return
      pen.box(9, 4, 26, 12, WHITE)
      pen.box(33, 14, 5, 2, WHITE)
      const said = progress(time, 1.75, 2.4)
      pen.box(12, 7, 20 * Math.min(1, said * 2), 2, BLUE)
      pen.box(12, 11, 13 * Math.max(0, said * 2 - 1), 2, AZURE)
    },
  },
  relay: {
    length: 2.8,
    /**
     * One envelope grows wings and flies away while the others stay.
     */
    draw(pen, time) {
      pen.floor()
      pen.envelope(11, 32, 18, 11, 0.12)
      pen.envelope(27, 32, 18, 11, -0.08)
      const wings = easeOut(progress(time, 0.3, 0.7))
      const flight = progress(time, 0.8, 2.1)
      const travelled = flight * flight * (3 - 2 * flight)
      const centerX = mix(18, 37, travelled)
      const centerY = mix(23, 13, travelled) + (time > 2.1 ? 0 : Math.sin(time * 9) * wings)
      const beat = flight > 0 && time < 2.6 ? Math.sin(time * 24) : 1
      for (const direction of [-1, 1]) {
        for (let feather = 0; feather < 9 * wings; feather++) {
          const lift = Math.round(feather * 0.75 * beat)
          const left = centerX + direction * (9 + feather) - (direction < 0 ? 1 : 0)
          pen.box(left, centerY - 5 - lift, 1, Math.max(2, 8 - Math.abs(feather - 3)), feather % 3 === 2 ? AZURE : WHITE)
        }
      }
      pen.envelope(centerX, centerY, 20, 13, -0.1 * travelled)
      if (travelled <= 0.3) return
      for (let dash = 0; dash < 4; dash++) {
        pen.box(centerX - 15 - dash * 5, centerY + 10 + dash * 3, 3, 1, dash % 2 ? GOLD : GOLD_LIGHT)
      }
    },
  },
}

/**
 * Draw one picture at a moment, given in seconds since it began.
 */
export function drawEnvelopeScene(surface: Surface, name: EnvelopeSceneName, time: number): void {
  const pen = new Pen(surface)
  pen.background()
  envelopeScenes[name].draw(pen, time)
}
