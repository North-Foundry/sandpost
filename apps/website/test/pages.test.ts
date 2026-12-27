import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { commandLineDownloads, containerCommand, desktopDownloads, version } from '../.vitepress/data/downloads.ts'

const siteDirectory = resolve(fileURLToPath(import.meta.url), '..', '..')

/**
 * Every download of the home page belongs to the same release.
 */
test('downloads name the published release', () => {
  for (const { url } of [...desktopDownloads, ...commandLineDownloads]) {
    assert.equal(url.split(version).length, 3, url)
  }
  assert.ok(containerCommand.endsWith(`:${version}`))
})

/**
 * The favicon is served from a copy, which must stay the brand's drawing.
 */
test('the favicon is the brand favicon', () => {
  assert.equal(
    readFileSync(join(siteDirectory, 'src', 'public', 'favicon.svg'), 'utf8'),
    readFileSync(join(siteDirectory, '..', '..', 'assets', 'brand', 'sandpost-favicon.svg'), 'utf8'),
  )
})
