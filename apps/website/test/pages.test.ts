import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const siteDirectory = resolve(fileURLToPath(import.meta.url), '..', '..')

/**
 * The favicon is served from a copy, which must stay the brand's drawing.
 */
test('the favicon is the brand favicon', () => {
  assert.equal(
    readFileSync(join(siteDirectory, 'pages', 'public', 'favicon.svg'), 'utf8'),
    readFileSync(join(siteDirectory, '..', '..', 'assets', 'brand', 'sandpost-favicon.svg'), 'utf8'),
  )
})
