import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { app, BrowserWindow, nativeImage, type NativeImage } from 'electron'
import { appIconFiles } from '../icon/artwork.ts'
import { animatedLogoSvg, faviconSvg, logoSvg } from '../icon/logo.ts'
import {
  diskImage, diskImageBackground, installerHeader, installerHeaderImage, installerSidebar, installerSidebarImage,
  type ArtworkSize,
} from '../installer/artwork.ts'

const run = promisify(execFile)
const brandDirectory = path.resolve(import.meta.dirname, '../../../assets/brand')
const installerDirectory = path.join(brandDirectory, 'installer')
const iconDocument = path.join(brandDirectory, 'Sandpost.icon')
const flatIcon = path.join(brandDirectory, 'sandpost-icon-1024.png')
// The container build receives only `apps/`, so the frontend keeps its own copies.
const frontendAssets = path.resolve(import.meta.dirname, '../../frontend/src/assets')

/**
 * Turn an image into pixels with Chromium, `scale` pixels for each point. With `asDockIcon` it gets
 * the margin and shadow that macOS expects around an icon it does not draw itself.
 */
async function render(window: BrowserWindow, image: { type: string, content: string | Buffer }, size: ArtworkSize, { scale = 1, asDockIcon = false } = {}): Promise<NativeImage> {
  const source = `data:${image.type};base64,${Buffer.from(image.content).toString('base64')}`
  const rendered = await window.webContents.executeJavaScript(`(async () => {
    const image = new Image()
    image.src = ${JSON.stringify(source)}
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = ${size.width * scale}
    canvas.height = ${size.height * scale}
    const context = canvas.getContext('2d')
    context.imageSmoothingQuality = 'high'
    const margin = ${asDockIcon} ? canvas.width * 100 / 1024 : 0
    if (margin) {
      context.shadowColor = 'rgb(0 0 0 / 30%)'
      context.shadowBlur = canvas.width * 20 / 1024
      context.shadowOffsetY = canvas.width * 10 / 1024
    }
    // The system's own icons sit slightly above the middle, to leave room for the shadow.
    context.drawImage(image, margin, margin * 0.9, canvas.width - margin * 2, canvas.height - margin * 2)
    return canvas.toDataURL('image/png')
  })()`) as string
  return nativeImage.createFromDataURL(rendered)
}

/**
 * Encode an opaque image as a 24-bit Windows bitmap, the only format NSIS reads.
 */
function encodeBitmap(image: NativeImage): Buffer {
  const { width, height } = image.getSize()
  const pixels = image.toBitmap()
  const headerSize = 54
  // Rows go from bottom to top, each padded to four bytes.
  const rowSize = Math.ceil(width * 3 / 4) * 4
  const file = Buffer.alloc(headerSize + rowSize * height)
  file.write('BM')
  file.writeUInt32LE(file.length, 2)
  file.writeUInt32LE(headerSize, 10)
  file.writeUInt32LE(40, 14)
  file.writeInt32LE(width, 18)
  file.writeInt32LE(height, 22)
  file.writeUInt16LE(1, 26)
  file.writeUInt16LE(24, 28)
  file.writeUInt32LE(rowSize * height, 34)
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      // Both formats store blue, green and red in this order.
      const source = (row * width + column) * 4
      pixels.copy(file, headerSize + (height - 1 - row) * rowSize + column * 3, source, source + 3)
    }
  }
  return file
}

/**
 * Write the logo, the browser tab icon and the layered icon that electron-builder packages for macOS.
 */
async function writeDrawings(): Promise<void> {
  for (const [name, content] of Object.entries(appIconFiles())) {
    const file = path.join(iconDocument, name)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, content)
  }
  await writeFile(path.join(brandDirectory, 'sandpost-logo.svg'), logoSvg())
  await writeFile(path.join(brandDirectory, 'sandpost-favicon.svg'), faviconSvg())
  await writeFile(path.join(frontendAssets, 'sandpost-favicon.svg'), faviconSvg())
  await writeFile(path.join(frontendAssets, 'sandpost-mark.svg'), animatedLogoSvg())
}

/**
 * Write the images the macOS and Windows installers show.
 */
async function writeInstallerImages(window: BrowserWindow): Promise<void> {
  const drawing = (content: string) => ({ type: 'image/svg+xml', content })
  const background = drawing(diskImageBackground())
  await mkdir(installerDirectory, { recursive: true })
  await writeFile(path.join(installerDirectory, 'disk-image.png'), (await render(window, background, diskImage)).toPNG())
  await writeFile(path.join(installerDirectory, 'disk-image@2x.png'), (await render(window, background, diskImage, { scale: 2 })).toPNG())
  await writeFile(path.join(installerDirectory, 'windows-sidebar.bmp'), encodeBitmap(await render(window, drawing(installerSidebarImage(logoSvg())), installerSidebar)))
  await writeFile(path.join(installerDirectory, 'windows-header.bmp'), encodeBitmap(await render(window, drawing(installerHeaderImage(logoSvg())), installerHeader)))
}

/**
 * Let Icon Composer, which comes with Xcode 26, light the layers of the icon and render it flat.
 */
async function renderFlatIcon(): Promise<void> {
  if (process.platform !== 'darwin') throw new Error('The icon images are not updated: Icon Composer runs only on macOS.')
  const { stdout } = await run('xcode-select', ['--print-path'])
  const composer = path.join(stdout.trim(), '../Applications/Icon Composer.app/Contents/Executables/ictool')
  if (!existsSync(composer)) throw new Error('The icon images are not updated: they need Xcode 26 or later, selected with xcode-select.')
  await run(composer, [
    iconDocument, '--export-image', '--output-file', flatIcon,
    '--platform', 'macOS', '--rendition', 'Default', '--width', '1024', '--height', '1024', '--scale', '1',
  ])
}

/**
 * Write the icon in the sizes and formats of the Dock, the About panel, the notifications and macOS.
 */
async function writeIconImages(window: BrowserWindow): Promise<void> {
  const icon = { type: 'image/png', content: await readFile(flatIcon) }
  const square = async (side: number, asDockIcon = false): Promise<Buffer> => (
    (await render(window, icon, { width: side, height: side }, { asDockIcon })).toPNG()
  )
  await writeFile(path.join(brandDirectory, 'sandpost-icon-48.png'), await square(48))
  await writeFile(path.join(brandDirectory, 'sandpost-dock-512.png'), await square(512, true))
  await writeFile(path.join(frontendAssets, 'sandpost-notification.png'), await square(1024))

  const workDirectory = await mkdtemp(path.join(tmpdir(), 'sandpost-icon-'))
  try {
    const iconSet = path.join(workDirectory, 'Sandpost.iconset')
    await mkdir(iconSet)
    for (const side of [16, 32, 128, 256, 512]) {
      await writeFile(path.join(iconSet, `icon_${side}x${side}.png`), await square(side, true))
      await writeFile(path.join(iconSet, `icon_${side}x${side}@2x.png`), await square(side * 2, true))
    }
    await run('iconutil', ['--convert', 'icns', '--output', path.join(brandDirectory, 'Sandpost.icns'), iconSet])
  } finally {
    await rm(workDirectory, { recursive: true })
  }
}

/**
 * Draw every image of the brand from its source. The icon images come last, because only a Mac with
 * Xcode can render them.
 */
async function main(): Promise<void> {
  await app.whenReady()
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  await window.loadURL('about:blank')
  await writeDrawings()
  await writeInstallerImages(window)
  await renderFlatIcon()
  await writeIconImages(window)
  console.log(`Artwork written to ${brandDirectory} and ${frontendAssets}`)
}

app.commandLine.appendSwitch('force-color-profile', 'srgb')
app.commandLine.appendSwitch('force-device-scale-factor', '1')
main().then(() => app.exit(0), (error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  app.exit(1)
})
