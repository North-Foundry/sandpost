import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { appIconFiles, logoSvg } from '../icon/artwork.ts'

const run = promisify(execFile)
const brandDirectory = path.resolve(import.meta.dirname, '../../../assets/brand')
const iconDocument = path.join(brandDirectory, 'Sandpost.icon')

/**
 * Write the layered icon that electron-builder packages for macOS.
 */
async function writeIconDocument(): Promise<void> {
  for (const [name, content] of Object.entries(appIconFiles())) {
    const file = path.join(iconDocument, name)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, content)
  }
}

/**
 * Let Icon Composer, which comes with Xcode 26, light the layers and render the flat icon that
 * Windows and Linux use.
 */
async function renderFlatIcon(): Promise<void> {
  const { stdout } = await run('xcode-select', ['--print-path'])
  const composer = path.join(stdout.trim(), '../Applications/Icon Composer.app/Contents/Executables/ictool')
  if (!existsSync(composer)) {
    throw new Error('The icon layers are written, but sandpost-icon-1024.png is not: it needs Xcode 26 or later, selected with xcode-select.')
  }
  await run(composer, [
    iconDocument, '--export-image', '--output-file', path.join(brandDirectory, 'sandpost-icon-1024.png'),
    '--platform', 'macOS', '--rendition', 'Default', '--width', '1024', '--height', '1024', '--scale', '1',
  ])
}

await writeIconDocument()
await writeFile(path.join(brandDirectory, 'sandpost-logo.svg'), logoSvg())
if (process.platform === 'darwin') await renderFlatIcon()
else console.warn('sandpost-icon-1024.png was not rendered: Icon Composer runs only on macOS.')
console.log(`App icon written to ${brandDirectory}`)
