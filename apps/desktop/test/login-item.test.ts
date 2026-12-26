import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { LoginItemSettings, Settings } from 'electron'
import { onTestFinished, test } from 'vitest'
import { backgroundState, setLoginStart } from '../src/main/login-item'
import { PreferenceFile } from '../src/main/preferences'

/**
 * Stand in for the login items of macOS, which follow the requests, beside a new preference file.
 */
function setup(status: LoginItemSettings['status'] = 'not-registered') {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'sandpost-login-'))
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }))
  const preferences = new PreferenceFile(path.join(directory, 'desktop.json'))
  const requests: Settings[] = []
  const app = {
    getLoginItemSettings: () => ({ status }) as LoginItemSettings,
    setLoginItemSettings: (settings: Settings) => {
      requests.push(settings)
      status = settings.openAtLogin ? 'enabled' : 'not-registered'
    },
  }
  return { app, preferences, requests, state: () => backgroundState(app, preferences) }
}

test('each choice about login is reported back, asking macOS only when it changes', () => {
  const { app, preferences, requests, state } = setup()
  assert.equal(state().loginStart, 'off')
  for (const choice of ['background', 'window', 'background', 'off', 'off'] as const) {
    setLoginStart(app, preferences, choice)
    assert.equal(state().loginStart, choice)
  }
  assert.deepEqual(requests, [{ openAtLogin: true }, { openAtLogin: false }])
})

test('without a server that goes on, opening at login opens the window', () => {
  const { app, preferences, state } = setup()
  setLoginStart(app, preferences, 'background')
  preferences.update({ keepRunning: false })
  assert.equal(state().loginStart, 'window')
  preferences.update({ keepRunning: true })
  assert.equal(state().loginStart, 'background')
})

test('changes made in System Settings are followed', () => {
  assert.deepEqual(setup('requires-approval').state(), { keepRunning: true, loginStart: 'background', loginNeedsApproval: true, welcomed: false })
  assert.deepEqual(setup('not-found').state(), { keepRunning: true, loginStart: 'off', loginNeedsApproval: false, welcomed: false })
})
