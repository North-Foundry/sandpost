import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { onTestFinished, test } from 'vitest'
import { backgroundState, LoginItem, setLoginStart } from '../src/main/login-item'
import { PreferenceFile } from '../src/main/preferences'

/**
 * The agent exists only on macOS, and Windows does not allow the characters of the app's folder below.
 */
const agentTest = test.skipIf(process.platform === 'win32')

/**
 * Give the login item a home folder and an app of its own, beside a new preference file.
 */
function setup() {
  const home = mkdtempSync(path.join(os.tmpdir(), 'sandpost-login-'))
  onTestFinished(() => rmSync(home, { recursive: true, force: true }))
  const bundle = path.join(home, 'Tom & <Ada>', 'Sandpost.app')
  mkdirSync(bundle, { recursive: true })
  const item = new LoginItem(home, bundle)
  const preferences = new PreferenceFile(path.join(home, 'desktop.json'))
  const file = path.join(home, 'Library/LaunchAgents/eu.northfoundry.sandpost.login.plist')
  return { home, bundle, item, preferences, file, state: () => backgroundState(item, preferences) }
}

agentTest('each choice about login is reported back', () => {
  const { file, item, preferences, state } = setup()
  assert.equal(state().loginStart, 'off')
  for (const choice of ['background', 'window', 'background', 'off', 'off'] as const) {
    setLoginStart(item, preferences, choice)
    assert.equal(state().loginStart, choice)
    assert.equal(existsSync(file), choice !== 'off')
  }
})

agentTest('without a server that goes on, opening at login opens the window', () => {
  const { item, preferences, state } = setup()
  setLoginStart(item, preferences, 'background')
  preferences.update({ keepRunning: false })
  assert.equal(state().loginStart, 'window')
  preferences.update({ keepRunning: true })
  assert.equal(state().loginStart, 'background')
})

agentTest('a choice that cannot be saved is reported and changes nothing', () => {
  const { home, item, preferences, state } = setup()
  writeFileSync(path.join(home, 'Library'), 'not a folder')
  assert.throws(() => setLoginStart(item, preferences, 'window'))
  assert.deepEqual(state(), { keepRunning: true, loginStart: 'off', welcomed: false })
  assert.equal(preferences.current.windowAtLogin, false)
})

agentTest('the agent follows an app that was moved, but not another copy of it', () => {
  const { bundle, file, home, item } = setup()
  item.repair()
  assert.equal(item.enabled, false)
  item.set(true)
  const saved = readFileSync(file, 'utf8')
  const copy = new LoginItem(home, path.join(home, 'Copy.app'))
  copy.repair()
  assert.equal(readFileSync(file, 'utf8'), saved)
  rmSync(bundle, { recursive: true })
  copy.repair()
  assert.match(readFileSync(file, 'utf8'), /Copy\.app/)
})

test.runIf(process.platform === 'darwin')('macOS reads the agent and the path of the app', () => {
  const { bundle, file, item } = setup()
  item.set(true)
  const agent = JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', file], { encoding: 'utf8' })) as Record<string, unknown>
  assert.deepEqual(agent.ProgramArguments, ['/usr/bin/open', '-a', bundle, '--args', '--opened-at-login'])
  assert.equal(agent.RunAtLoad, true)
})
