import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'vitest'
import configuration from '../electron-builder'
import { diskImage, diskImageBackground, installerHeader, installerSidebar } from '../installer/artwork'

/**
 * Read a file the packaging configuration names, relative to the desktop workspace.
 */
function packagingFile(file: string): Buffer {
  return readFileSync(path.resolve(import.meta.dirname, '..', file))
}

/**
 * Read the pixel size of a PNG image from its header.
 */
function pngSize(file: string) {
  const image = packagingFile(file)
  return { width: image.readUInt32BE(16), height: image.readUInt32BE(20) }
}

/**
 * Read what NSIS checks in a Windows bitmap: its size and color depth.
 */
function bitmapFormat(file: string) {
  const image = packagingFile(file)
  assert.equal(image.toString('latin1', 0, 2), 'BM')
  return { width: image.readInt32LE(18), height: image.readInt32LE(22), depth: image.readUInt16LE(28) }
}

test('the disk image background matches the Finder window at both densities', () => {
  const { background } = configuration.dmg
  assert.deepEqual(pngSize(background), { width: diskImage.width, height: diskImage.height })
  assert.deepEqual(pngSize(background.replace('.png', '@2x.png')), { width: diskImage.width * 2, height: diskImage.height * 2 })
})

test('the disk image offers the app and the Applications folder inside the window', () => {
  const { contents, iconSize } = configuration.dmg
  assert.deepEqual(contents.map((item) => item.type), ['file', 'link'])
  for (const { x, y } of contents) {
    assert.ok(x >= iconSize / 2 && x <= diskImage.width - iconSize / 2)
    assert.ok(y >= iconSize / 2 && y <= diskImage.height - iconSize / 2)
  }
})

test('the installer artwork is the same every time it is drawn', () => {
  assert.equal(diskImageBackground(), diskImageBackground())
})

test('the Windows installer images have the format NSIS reads', () => {
  assert.deepEqual(bitmapFormat(configuration.nsis.installerSidebar), { ...installerSidebar, depth: 24 })
  assert.deepEqual(bitmapFormat(configuration.nsis.installerHeader), { ...installerHeader, depth: 24 })
})
