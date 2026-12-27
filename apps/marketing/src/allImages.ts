import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { marketingRoot } from './files.ts'
import { saveImage, type MarketingImage } from './image.ts'
import { Studio } from './studio.ts'

// Draws every image with one browser and one Sandpost, or only those whose name starts with an argument.
const requested = process.argv.slice(2)
const directory = join(marketingRoot, 'images')
const scripts = readdirSync(directory)
  .filter((file) => file.endsWith('.ts'))
  .filter((file) => requested.length === 0 || requested.some((prefix) => file.startsWith(prefix)))
  .sort((first, second) => first.localeCompare(second, 'en', { numeric: true }))
if (scripts.length === 0) throw new Error(`No image starts with ${requested.join(' or ')}`)

const PARALLEL_IMAGES = 4

/**
 * Draw the scripts left in the queue, one after the other, until it is empty.
 */
async function drawQueue(queue: string[], studio: Studio): Promise<void> {
  for (let script = queue.shift(); script; script = queue.shift()) {
    const { default: image } = (await import(join(directory, script))) as { default: MarketingImage }
    await saveImage(image, studio)
  }
}

const studio = new Studio()
try {
  const drawings = Array.from({ length: PARALLEL_IMAGES }, () => drawQueue(scripts, studio))
  // Wait for every drawing before closing the browser, also when one of them fails.
  const failures = (await Promise.allSettled(drawings)).filter((result) => result.status === 'rejected')
  if (failures.length > 0) throw new AggregateError(failures.map(({ reason }) => reason as unknown))
} finally {
  await studio.close()
}
