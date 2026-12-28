import { chromium, type Browser, type Page } from 'playwright-core'
import { CARD_SIZE, cardDocument } from './design.ts'
import { startDemoServer, type DemoServer } from './demoServer.ts'
import { pngDataUrl } from './files.ts'

/**
 * How the application is shown in a capture. `scale` is the number of image pixels per CSS pixel.
 */
export interface ScreenOptions {
  theme?: string
  appearance?: 'light' | 'dark'
  width?: number
  height?: number
  scale?: number
}

/**
 * The message opened when a capture names no other.
 */
const FEATURED_MESSAGE = 'Thanks for your order'

/**
 * Takes the pictures: captures screens of a real Sandpost with sample data and draws cards. The
 * browser and Sandpost start at first use, so a card without screens needs no built executable.
 */
export class Studio {
  #browser: Promise<Browser> | undefined
  #server: Promise<DemoServer> | undefined

  /**
   * Draw a card from the HTML of its content, as a PNG 1.5 times its size.
   */
  async card(content: string, size = CARD_SIZE): Promise<Buffer> {
    const browser = await this.#startBrowser()
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1.5 })
    try {
      await page.setContent(cardDocument(content, size))
      await page.evaluate(() => document.fonts.ready)
      return await page.screenshot()
    } finally {
      await page.close()
    }
  }

  /**
   * Capture the inbox with one message open, found by its subject.
   */
  async inbox({ subject, ...options }: ScreenOptions & { subject?: string } = {}): Promise<Buffer> {
    return this.capture('/mail', options, async (page) => {
      await openMessage(page, subject)
      return page.screenshot()
    })
  }

  /**
   * Capture the same message on its Compatibility tab.
   */
  async compatibility(options: ScreenOptions = {}): Promise<Buffer> {
    return this.capture('/mail', options, async (page) => {
      await openMessage(page)
      await page.getByRole('tab', { name: 'Compatibility' }).click()
      await page.getByText(/Works in \d+ of \d+/).waitFor()
      await settle(page)
      return page.screenshot()
    })
  }

  /**
   * Capture only what SpamAssassin says about a message: verdict, score and the rules that matched.
   */
  async spamResult(subject: string, options: ScreenOptions = {}): Promise<Buffer> {
    const { installSpamEngine } = await this.#startServer()
    await installSpamEngine()
    return this.capture('/mail', { height: 1200, scale: 3, ...options }, async (page) => {
      await openMessage(page, subject)
      await page.getByRole('tab', { name: 'Spam' }).click()
      const result = page.getByRole('region', { name: 'Result of SpamAssassin' })
      await result.getByText(/^Spam threshold/).waitFor()
      await settle(page)
      return result.screenshot()
    })
  }

  /**
   * Capture the scopes page on the filter of the first scope.
   */
  async scopes(options: ScreenOptions = {}): Promise<Buffer> {
    return this.capture('/admin/scopes', options, async (page) => {
      await page.getByRole('tab', { name: 'Filter' }).click()
      await settle(page)
      return page.screenshot()
    })
  }

  /**
   * Capture the users page.
   */
  async users(options: ScreenOptions = {}): Promise<Buffer> {
    return this.capture('/admin/users', options, async (page) => {
      await page.getByText('QA Bot').first().waitFor()
      await settle(page)
      return page.screenshot()
    })
  }

  /**
   * Capture only the dialog that edits the script of a Persona.
   */
  async personaScript(persona: string, options: ScreenOptions = {}): Promise<Buffer> {
    return this.#personaDialog(persona, /^Edit/, options, async (page) => {
      await page.getByRole('dialog').getByRole('tab', { name: 'Script' }).click()
    })
  }

  /**
   * Capture only the panel with what a Persona did with one message.
   */
  async personaActivity(persona: string, subject: string, options: ScreenOptions = {}): Promise<Buffer> {
    return this.#personaDialog(persona, /activity/i, options, async (page) => {
      await page.getByRole('dialog').getByText(subject).first().click()
    })
  }

  /**
   * Open a page of Sandpost as the owner and take a picture of it. Use it for screens without a
   * method of their own; the page is closed when `take` returns.
   */
  async capture(path: string, options: ScreenOptions, take: (page: Page) => Promise<Buffer>): Promise<Buffer> {
    const { theme = 'sandpost', appearance = 'light', width = 1440, height = 810, scale = 2 } = options
    const browser = await this.#startBrowser()
    const server = await this.#startServer()
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: scale,
      colorScheme: appearance,
      locale: 'en-US',
      reducedMotion: 'reduce'
    })
    try {
      await context.addInitScript(
        ([themeName, themeAppearance]) => {
          localStorage.setItem('sandpost.themeName', themeName!)
          localStorage.setItem('sandpost.theme', themeAppearance!)
        },
        [theme, appearance]
      )
      const page = await context.newPage()
      await signIn(page, server)
      await page.goto(server.url + path)
      return await take(page)
    } finally {
      await context.close()
    }
  }

  /**
   * Close the browser and stop Sandpost, if they were started.
   */
  async close(): Promise<void> {
    const [browser, server] = await Promise.allSettled([this.#browser, this.#server])
    if (browser.status === 'fulfilled') await browser.value?.close()
    if (server.status === 'fulfilled') await server.value?.stop()
  }

  /**
   * Open a Persona from its menu in the sidebar, let `prepare` choose the view and capture the dialog.
   */
  async #personaDialog(
    persona: string,
    menuItem: RegExp,
    options: ScreenOptions,
    prepare: (page: Page) => Promise<void>
  ): Promise<Buffer> {
    return this.capture('/mail', { width: 1280, height: 900, scale: 3, ...options }, async (page) => {
      await page.getByRole('button', { name: `Actions for ${persona}` }).click()
      await page.getByRole('menuitem', { name: menuItem }).click()
      await prepare(page)
      await settle(page)
      return page.getByRole('dialog').screenshot()
    })
  }

  /**
   * Start Sandpost with the sample data once.
   */
  #startServer(): Promise<DemoServer> {
    return (this.#server ??= startDemoServer())
  }

  /**
   * Start the installed Google Chrome once, without a window.
   */
  #startBrowser(): Promise<Browser> {
    return (this.#browser ??= chromium.launch({ channel: 'chrome' }))
  }
}

/**
 * Sign the page in as the sample owner, without going through the form.
 */
export async function signIn(page: Page, { url, credentials }: DemoServer): Promise<void> {
  await page.goto(`${url}/login`)
  const status = await page.evaluate(async (body) => {
    const headers = { 'Content-Type': 'application/json' }
    return (await fetch('/api/v1/login', { method: 'POST', headers, body })).status
  }, JSON.stringify(credentials))
  if (status !== 200) throw new Error(`Sandpost refused the sample owner: ${status}`)
}

/**
 * Open a message by its subject and wait for its content.
 */
async function openMessage(page: Page, subject = FEATURED_MESSAGE): Promise<void> {
  await page.getByText(subject).first().click()
  await settle(page)
}

/**
 * Wait until requests have ended and the last changes are painted.
 */
async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(1500)
  await page.evaluate(() => document.fonts.ready)
}

/**
 * Capture a screen and return it ready for the `src` of an image on a card.
 */
export async function asSource(capture: Promise<Buffer>): Promise<string> {
  return pngDataUrl(await capture)
}
