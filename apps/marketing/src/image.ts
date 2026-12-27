import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { outputDirectory } from './files.ts'
import { Studio } from './studio.ts'

/**
 * One marketing image: its file name in `output/` and the function that draws it as a PNG.
 */
export interface MarketingImage {
  name: string
  draw: (studio: Studio) => Promise<Buffer>
}

/**
 * Draw an image and write it to `output/<name>.png`.
 */
export async function saveImage(image: MarketingImage, studio: Studio): Promise<void> {
  const png = await image.draw(studio)
  mkdirSync(outputDirectory, { recursive: true })
  const destination = join(outputDirectory, `${image.name}.png`)
  writeFileSync(destination, png)
  console.log(destination)
}

/**
 * Declare the image drawn by a script, named after its file. When that script is the one Node.js
 * was started with, also draw it; when another module imports it, only return the declaration.
 */
export async function defineImage(scriptPath: string, draw: MarketingImage['draw']): Promise<MarketingImage> {
  const image = { name: basename(scriptPath, '.ts'), draw }
  if (process.argv[1] === scriptPath) {
    const studio = new Studio()
    try {
      await saveImage(image, studio)
    } finally {
      await studio.close()
    }
  }
  return image
}
