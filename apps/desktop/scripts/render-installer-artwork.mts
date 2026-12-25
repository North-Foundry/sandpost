import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { app, BrowserWindow, nativeImage, type NativeImage } from 'electron'
import {
  diskImage, diskImageBackground, installerHeader, installerHeaderImage, installerSidebar, installerSidebarImage,
  type ArtworkSize,
} from '../installer/artwork.ts'

const brandDirectory = path.resolve(import.meta.dirname, '../../../assets/brand')
const outputDirectory = path.join(brandDirectory, 'installer')

/**
 * Turn an SVG document into pixels with Chromium, `scale` pixels for each point.
 */
async function render(window: BrowserWindow, svg: string, size: ArtworkSize, scale = 1): Promise<NativeImage> {
  const source = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  const rendered = await window.webContents.executeJavaScript(`(async () => {
    const image = new Image()
    image.src = ${JSON.stringify(source)}
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = ${size.width * scale}
    canvas.height = ${size.height * scale}
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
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
 * Write the images the macOS and Windows installers show.
 */
async function main(): Promise<void> {
  await app.whenReady()
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  await window.loadURL('about:blank')
  const logo = await readFile(path.join(brandDirectory, 'sandpost-mark-light.svg'), 'utf8')
  const background = diskImageBackground()
  await mkdir(outputDirectory, { recursive: true })
  await writeFile(path.join(outputDirectory, 'disk-image.png'), (await render(window, background, diskImage)).toPNG())
  await writeFile(path.join(outputDirectory, 'disk-image@2x.png'), (await render(window, background, diskImage, 2)).toPNG())
  await writeFile(path.join(outputDirectory, 'windows-sidebar.bmp'), encodeBitmap(await render(window, installerSidebarImage(logo), installerSidebar)))
  await writeFile(path.join(outputDirectory, 'windows-header.bmp'), encodeBitmap(await render(window, installerHeaderImage(logo), installerHeader)))
  console.log(`Installer artwork written to ${outputDirectory}`)
}

app.commandLine.appendSwitch('force-color-profile', 'srgb')
app.commandLine.appendSwitch('force-device-scale-factor', '1')
main().then(() => app.exit(0), (error: unknown) => {
  console.error(error)
  app.exit(1)
})
