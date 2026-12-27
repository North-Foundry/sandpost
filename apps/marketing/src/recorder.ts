import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Locator, type Page } from 'playwright-core'
import type { DemoServer } from './demoServer.ts'
import { marketingRoot } from './files.ts'
import { signIn } from './studio.ts'

/**
 * One version of a recording: the size of the page in CSS pixels and that of the encoded video.
 */
export interface Cut {
  name: string
  width: number
  height: number
  videoWidth: number
  videoHeight: number
  bitsPerSecond: number
  /**
   * Whether to draw the pointer as a fingertip instead of an arrow.
   */
  touch: boolean
}

/**
 * Seconds at which a chapter begins and at which it is shown best without motion.
 */
export interface ChapterTimes {
  start: number
  still: number
}

/**
 * The height of the browser's own bars, which the size of a window includes.
 */
const WINDOW_BARS = 87

const ARROW =
  '<svg width="26" height="30" viewBox="0 0 26 30"><path d="M3 2v21l5.6-5 3.7 8.6 4-1.7-3.7-8.4h7.6z" fill="#0e1b37" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>'
const FINGERTIP =
  '<svg width="34" height="34" style="margin:-15px"><circle cx="17" cy="17" r="14" fill="#0e1b3755" stroke="#fff" stroke-width="2"/></svg>'

/**
 * Uses the application like a person, with a visible pointer, and notes when each chapter happens.
 */
export class Performer {
  readonly page: Page
  readonly chapters: Record<string, { start: number; still?: number }> = {}
  #position: [number, number]
  #chapter = ''

  constructor(page: Page, { width }: Cut) {
    this.page = page
    this.#position = [width * 0.62, 560]
  }

  /**
   * Draw the pointer, which a recording does not include.
   */
  async showPointer(shape: string): Promise<void> {
    await this.page.evaluate(
      ([svg, [x, y]]) => {
        const pointer = document.createElement('div')
        pointer.id = 'tour-pointer'
        pointer.innerHTML = svg
        pointer.style.cssText = `position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(${x}px,${y}px)`
        const style = document.createElement('style')
        style.textContent =
          '#tour-pointer{transition:transform var(--duration,.6s) cubic-bezier(.45,.05,.25,1)!important}' +
          '#tour-pointer svg{transition:scale .12s!important;transform-origin:3px 2px}#tour-pointer.pressed svg{scale:.8}'
        document.documentElement.append(pointer, style)
      },
      [shape, this.#position] as const
    )
  }

  /**
   * Begin a chapter now.
   */
  chapter(label: string): void {
    this.#chapter = label
    this.chapters[label] = { start: Date.now() / 1000 }
  }

  /**
   * Choose this moment to show the chapter without motion.
   */
  still(): void {
    this.chapters[this.#chapter]!.still = Date.now() / 1000
  }

  /**
   * Leave time to look, in milliseconds.
   */
  async pause(duration: number): Promise<void> {
    await this.page.waitForTimeout(duration)
  }

  /**
   * Move the pointer to a point of the page, slower the farther it is.
   */
  async move(x: number, y: number): Promise<void> {
    const distance = Math.hypot(x - this.#position[0], y - this.#position[1])
    const duration = Math.round(Math.min(750, 280 + distance * 0.7))
    await this.page.evaluate(
      ([left, top, milliseconds]) => {
        const pointer = document.getElementById('tour-pointer')!
        pointer.style.setProperty('--duration', `${milliseconds}ms`)
        pointer.style.transform = `translate(${left}px,${top}px)`
      },
      [x - 3, y - 2, duration] as const
    )
    this.#position = [x, y]
    await this.pause(duration + 60)
    await this.page.mouse.move(x, y)
  }

  /**
   * Move to an element and click it, at a fraction of its width.
   */
  async click(target: Locator, fraction = 0.5): Promise<void> {
    await target.first().scrollIntoViewIfNeeded()
    const box = await target.first().boundingBox()
    if (!box) throw new Error(`Nothing to click: ${target}`)
    await this.move(box.x + box.width * fraction, box.y + box.height / 2)
    await this.page.evaluate(() => document.getElementById('tour-pointer')!.classList.add('pressed'))
    await this.pause(90)
    await this.page.mouse.click(...this.#position)
    await this.page.evaluate(() => document.getElementById('tour-pointer')!.classList.remove('pressed'))
  }
}

/**
 * Record what `perform` does as the sample owner. Write `<cut>.mp4` and one picture for each chapter
 * to `directory`, and return the times of the chapters. It needs macOS with its command line tools.
 */
export async function record(
  cut: Cut,
  server: DemoServer,
  directory: string,
  perform: (performer: Performer) => Promise<void>
): Promise<Record<string, ChapterTimes>> {
  const temporary = mkdtempSync(join(tmpdir(), 'sandpost-recording-'))
  const browser = await chromium.launch({
    channel: 'chrome',
    // A screencast has two pixels per CSS pixel only when the whole browser does, not an emulated page.
    args: ['--force-device-scale-factor=2', `--window-size=${cut.width},${cut.height + WINDOW_BARS}`]
  })
  try {
    const context = await browser.newContext({ viewport: null, locale: 'en-US' })
    context.setDefaultTimeout(10_000)
    await context.addInitScript(() => {
      // The messages are shown in frames, which have no storage.
      if (window.top !== window) return
      localStorage.setItem('sandpost.splash', 'false')
      localStorage.setItem('sandpost.theme', 'light')
      // Answered, so that no badge invites the owner to turn notifications on.
      localStorage.setItem('sandpost.notifications', 'false')
      if (!localStorage.getItem('sandpost.themeName')) localStorage.setItem('sandpost.themeName', 'sandpost')
    })
    const page = await context.newPage()
    await signIn(page, server)
    await page.goto(`${server.url}/mail`)
    await page.getByText('Thanks for your order').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    const performer = new Performer(page, cut)
    await performer.showPointer(cut.touch ? FINGERTIP : ARROW)
    await performer.pause(800)

    const frames: { second: number; path: string }[] = []
    const session = await context.newCDPSession(page)
    session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const path = join(temporary, `${frames.length}.jpg`)
      frames.push({ second: metadata.timestamp!, path })
      writeFileSync(path, Buffer.from(data, 'base64'))
      // The last frames can arrive while the browser is closing.
      session.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    })
    const size = { maxWidth: cut.width * 2, maxHeight: cut.height * 2 }
    await session.send('Page.startScreencast', { format: 'jpeg', quality: 95, everyNthFrame: 1, ...size })
    try {
      await perform(performer)
    } catch (error) {
      await page.screenshot({ path: join(directory, `${cut.name}-error.png`) })
      throw error
    }
    const end = Date.now() / 1000
    await session.send('Page.stopScreencast')

    const beginning = frames[0]!.second
    const list = join(temporary, 'frames.tsv')
    const lines = frames.map(({ second, path }) => `${second - beginning}\t${path}`)
    writeFileSync(list, [...lines, `${end - beginning}\t`].join('\n'))
    mkdirSync(directory, { recursive: true })
    const encoder = join(temporary, 'encodeVideo')
    execFileSync('swiftc', ['-O', '-suppress-warnings', join(marketingRoot, 'src/encodeVideo.swift'), '-o', encoder])
    const { name, videoWidth, videoHeight, bitsPerSecond } = cut
    // The encoder leaves files of its own beside the video.
    const video = join(temporary, 'video.mp4')
    execFileSync(encoder, [list, video, ...[videoWidth, videoHeight, bitsPerSecond].map(String)])
    copyFileSync(video, join(directory, `${name}.mp4`))

    const chapters = Object.entries(performer.chapters).map(([label, { start, still = start }]) => {
      const picture = frames.findLast(({ second }) => second <= still) ?? frames[0]!
      copyFileSync(picture.path, join(directory, `${name}-${label.toLowerCase()}.jpg`))
      const times = [start, still].map((moment) => Math.max(0, Math.round((moment - beginning) * 10) / 10))
      return [label, { start: times[0]!, still: times[1]! }]
    })
    return Object.fromEntries(chapters)
  } finally {
    await browser.close()
    rmSync(temporary, { recursive: true, force: true })
  }
}
