import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'
import { appIconFiles } from '../icon/artwork'

const iconDocument = path.resolve(import.meta.dirname, '../../../assets/brand/Sandpost.icon')

/**
 * The committed icon is what the script draws, so neither changes without the other.
 */
test.each(Object.entries(appIconFiles()))('the script draws the committed %s', async (name, content) => {
  expect(content).toBe(await readFile(path.join(iconDocument, name), 'utf8'))
})
