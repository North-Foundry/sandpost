import { readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))
export const marketingRoot = fileURLToPath(new URL('../', import.meta.url))
export const outputDirectory = join(marketingRoot, 'output')

const MEDIA_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
}

/**
 * Read a file and return it as a data URL, so that a page needs no access to the disk.
 */
export function fileDataUrl(path: string): string {
  const mediaType = MEDIA_TYPES[extname(path)]
  if (!mediaType) throw new Error(`No media type is known for ${path}`)
  return `data:${mediaType};base64,${readFileSync(path).toString('base64')}`
}

/**
 * Return a captured PNG as a data URL.
 */
export function pngDataUrl(png: Buffer): string {
  return `data:image/png;base64,${png.toString('base64')}`
}

/**
 * Return the stylesheet of a font family of the shared UI library, named as `<theme>/<font>`, with
 * its font files written inside it as data URLs.
 */
export function fontStylesheet(family: string): string {
  const stylesheet = import.meta.resolve(`@north-foundry/web-ui/fonts/${family}.css`)
  return readFileSync(fileURLToPath(stylesheet), 'utf8').replace(
    /url\(['"]?(\.[^'")]+)['"]?\)/g,
    (_, file: string) => `url(${fileDataUrl(fileURLToPath(new URL(file, stylesheet)))})`
  )
}
