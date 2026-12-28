import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { menu } from '../src/data/menu.ts'

const pagesDirectory = resolve(fileURLToPath(import.meta.url), '..', '..', 'pages')

/**
 * A page left out of the menu could only be found by its address, and a link to no page would fail.
 */
test('the menu lists every page of the documentation once', () => {
  const pages = readdirSync(join(pagesDirectory, 'docs'), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.md'))
    .map((file) => `/docs/${file.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')}`)
  const listed = menu.flatMap((group) => group.pages.map((page) => page.link))
  assert.deepEqual(listed.toSorted(), pages.toSorted())
})
