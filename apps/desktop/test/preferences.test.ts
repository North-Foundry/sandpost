import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { onTestFinished, test } from 'vitest'
import { PreferenceFile } from '../src/main/preferences'

/**
 * Name a preference file in a folder removed after the test.
 */
function temporaryFile(): string {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'sandpost-preferences-'))
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }))
  return path.join(directory, 'desktop.json')
}

test('the server goes on by default, and a choice survives a restart', () => {
  const file = temporaryFile()
  const preferences = new PreferenceFile(file)
  assert.equal(preferences.current.keepRunning, true)
  preferences.update({ keepRunning: false })
  assert.equal(preferences.current.keepRunning, false)
  assert.equal(new PreferenceFile(file).current.keepRunning, false)
})

test('damaged files and values of another type fall back to the defaults', () => {
  const file = temporaryFile()
  for (const content of ['{', 'null', '{"keepRunning":"no"}']) {
    writeFileSync(file, content)
    assert.equal(new PreferenceFile(file).current.keepRunning, true, content)
  }
})
