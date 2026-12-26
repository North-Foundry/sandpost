import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'
import { appIconFiles, logoSvg } from '../icon/artwork'

const brandDirectory = path.resolve(import.meta.dirname, '../../../assets/brand')

/**
 * The committed artwork is what the script draws, so neither changes without the other.
 */
test.each([
  ...Object.entries(appIconFiles()).map(([name, content]) => [`Sandpost.icon/${name}`, content] as const),
  ['sandpost-logo.svg', logoSvg()] as const,
])('the script draws the committed %s', async (name, content) => {
  expect(content).toBe(await readFile(path.join(brandDirectory, name), 'utf8'))
})
