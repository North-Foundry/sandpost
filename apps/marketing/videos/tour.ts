import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator } from 'playwright-core'
import { startDemoServer, type DemoServer } from '../src/demoServer.ts'
import { outputDirectory } from '../src/files.ts'
import { record, type ChapterTimes, type Cut, type Performer } from '../src/recorder.ts'
import { ARRIVING_MESSAGE, OWNER } from '../src/sampleData.ts'

/**
 * The versions of the tour the website plays: one for wide screens and one for phones.
 */
const CUTS: Cut[] = [
  { name: 'tour-wide', width: 1440, height: 900, videoWidth: 1920, videoHeight: 1200, bitsPerSecond: 950_000, touch: false },
  { name: 'tour-narrow', width: 500, height: 900, videoWidth: 750, videoHeight: 1350, bitsPerSecond: 600_000, touch: true }
]

/**
 * Show the application chapter by chapter. On a phone the sidebar is a drawer and a message covers
 * the list, so moving around takes more steps.
 */
async function perform(performer: Performer, server: DemoServer, phone: boolean): Promise<void> {
  const { page } = performer
  const dialog = page.getByRole('dialog')

  /**
   * Click something in the sidebar.
   */
  async function navigate(target: Locator): Promise<void> {
    if (phone) {
      await performer.click(page.getByRole('button', { name: 'Toggle sidebar' }))
      await performer.pause(550)
    }
    await performer.click(target, 0.3)
  }

  performer.chapter('Inspect')
  await performer.pause(700)
  await performer.click(page.getByText('Thanks for your order'))
  await performer.pause(1400)
  performer.still()
  await performer.pause(100)
  await performer.click(page.getByRole('tab', { name: /Compat/ }))
  await performer.pause(1500)
  await performer.click(page.getByRole('button', { name: /opacity/ }))
  await performer.pause(1900)
  await performer.click(page.getByRole('tab', { name: /Attach/ }))
  await performer.pause(1500)

  performer.chapter('Personas')
  await navigate(page.getByRole('link', { name: 'Careful Carl' }))
  await performer.pause(900)
  await server.send(ARRIVING_MESSAGE)
  const arriving = page.getByText(ARRIVING_MESSAGE.subject)
  await arriving.first().waitFor()
  await performer.pause(700)
  await performer.click(arriving)
  await performer.pause(1000)
  if (phone) {
    await performer.click(page.getByRole('button', { name: 'Back to messages' }))
    await performer.pause(500)
  }
  await performer.click(page.getByRole('button', { name: /^(Activity|.*activity.*)$/i }))
  await performer.pause(500)
  await performer.click(dialog.getByText(ARRIVING_MESSAGE.subject))
  await dialog.getByText(/Clicked link/).waitFor()
  await performer.pause(1500)
  performer.still()
  await performer.pause(800)
  await page.keyboard.press('Escape')
  await performer.pause(500)

  performer.chapter('Spam')
  await navigate(page.getByRole('link', { name: /^Inbox/ }))
  await performer.pause(800)
  await performer.click(page.getByText('LAST CHANCE'))
  await performer.pause(1700)
  await performer.click(page.getByRole('tab', { name: 'Spam' }))
  const result = page.getByRole('region', { name: 'Result of SpamAssassin' })
  await result.getByText(/^Spam threshold/).waitFor()
  await performer.pause(2600)
  performer.still()
  await performer.pause(1200)

  performer.chapter('Users')
  await navigate(page.getByRole('link', { name: 'Users' }))
  await performer.pause(1300)
  await performer.click(page.getByText('Priya Shah'))
  await performer.pause(700)
  await performer.click(page.getByRole('tab', { name: /Mail access/ }))
  await performer.pause(1300)
  await performer.click(dialog.getByRole('checkbox', { name: /Acme App/ }).or(dialog.getByText('Acme App', { exact: true })))
  await performer.pause(900)
  performer.still()
  await performer.pause(200)
  await performer.click(dialog.getByRole('button', { name: 'Save changes' }))
  await performer.pause(1100)

  performer.chapter('MCP')
  await navigate(page.getByRole('link', { name: 'MCP' }))
  await performer.pause(1100)
  await performer.click(page.locator('main').getByRole('button', { name: 'Create token' }).last())
  await performer.pause(600)
  await page.keyboard.type('Claude Code', { delay: 55 })
  await performer.pause(500)
  await performer.click(dialog.getByRole('button', { name: 'Create token' }))
  await performer.pause(1800)
  performer.still()
  await performer.pause(500)
  await performer.click(dialog.getByRole('checkbox'))
  await performer.pause(400)
  await performer.click(dialog.getByRole('button', { name: 'Done' }))
  await performer.pause(1000)

  performer.chapter('Themes')
  for (const theme of ['Windows XP', 'Windows 98']) {
    await navigate(page.getByText(OWNER.email))
    await performer.pause(350)
    await performer.click(page.getByRole('menuitem', { name: 'Settings' }))
    await performer.pause(600)
    if (phone) {
      // Close the drawer, which stays open over the settings.
      await performer.move(455, 500)
      await page.mouse.click(455, 500)
      await performer.pause(500)
    }
    await performer.click(page.getByRole('combobox', { name: /Theme/ }).or(page.getByRole('button', { name: /^Theme/ })).last())
    await performer.pause(600)
    const option = page.locator('[role=option],[role=menuitemradio]').filter({ hasText: theme })
    await option.first().evaluate((element) => element.scrollIntoView({ block: 'center' }))
    await performer.pause(350)
    await performer.click(option)
    await performer.pause(900)
    await navigate(page.getByRole('link', { name: /^Inbox/ }))
    await performer.pause(500)
    if (!(await page.getByRole('tab', { name: /Compat/ }).count())) await performer.click(page.getByText('Thanks for your order'))
    await performer.pause(1500)
    if (theme === 'Windows XP') performer.still()
    await performer.pause(500)
  }
}

const requested = process.argv.slice(2)
const cuts = CUTS.filter(({ name }) => !requested.length || requested.includes(name))
const directory = join(outputDirectory, 'tour')
mkdirSync(directory, { recursive: true })
// One after the other: two browsers recording together would drop frames.
for (const cut of cuts) {
  const server = await startDemoServer()
  let chapters: Record<string, ChapterTimes>
  try {
    await server.installSpamEngine()
    chapters = await record(cut, server, directory, (performer) => perform(performer, server, cut.touch))
  } finally {
    await server.stop()
  }
  writeFileSync(join(directory, `${cut.name}.json`), `${JSON.stringify(chapters, null, 2)}\n`)
  console.log(join(directory, `${cut.name}.mp4`), chapters)
}
