import assert from 'node:assert/strict'
import type { LoginItemSettings, Settings } from 'electron'
import { test } from 'vitest'
import { openAtLogin, setOpenAtLogin } from '../src/main/login-item'

/**
 * Stand in for the login items of macOS, recording the requests to change them.
 */
function loginItems(status: LoginItemSettings['status']) {
  const requests: Settings[] = []
  return {
    requests,
    getLoginItemSettings: () => ({ status }) as LoginItemSettings,
    setLoginItemSettings: (settings: Settings) => { requests.push(settings) },
  }
}

test('the state follows what macOS reports', () => {
  assert.equal(openAtLogin(loginItems('enabled')), 'on')
  assert.equal(openAtLogin(loginItems('requires-approval')), 'needs-approval')
  assert.equal(openAtLogin(loginItems('not-registered')), 'off')
  assert.equal(openAtLogin(loginItems('not-found')), 'off')
})

test('macOS is asked only for real changes', () => {
  for (const [status, enabled, requests] of [
    ['not-registered', true, [{ openAtLogin: true }]],
    ['not-registered', false, []],
    ['enabled', true, []],
    ['enabled', false, [{ openAtLogin: false }]],
    ['requires-approval', true, []],
    ['requires-approval', false, [{ openAtLogin: false }]],
  ] as const) {
    const items = loginItems(status)
    setOpenAtLogin(items, enabled)
    assert.deepEqual(items.requests, requests, `${status} ${enabled}`)
  }
})
