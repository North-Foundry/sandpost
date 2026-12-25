import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, realpathSync, symlinkSync, writeFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { onTestFinished, test } from 'vitest'
import { contentType, isPermissionGranted, resolveAsset, resolveDevelopmentUrl } from '../src/main/security'

test('development origin is local and cannot override a packaged renderer', () => {
  assert.equal(resolveDevelopmentUrl(true, 'https://untrusted.test/'), undefined)
  assert.equal(resolveDevelopmentUrl(false, undefined), undefined)
  assert.equal(resolveDevelopmentUrl(false, 'http://127.0.0.1:1420'), 'http://127.0.0.1:1420/')
  for (const value of ['https://untrusted.test/', 'file:///tmp/index.html', 'http://127.0.0.1/', 'http://user@127.0.0.1:1420/']) {
    assert.throws(() => resolveDevelopmentUrl(false, value))
  }
})

test('renderer may write to the clipboard and show notifications but receives no other permission', () => {
  const developmentUrl = 'http://127.0.0.1:1420/'
  assert.equal(isPermissionGranted('clipboard-sanitized-write', 'sandpost://app/mail', undefined), true)
  assert.equal(isPermissionGranted('clipboard-sanitized-write', 'sandpost://app', undefined), true)
  assert.equal(isPermissionGranted('clipboard-sanitized-write', 'http://127.0.0.1:1420/mail', developmentUrl), true)
  assert.equal(isPermissionGranted('clipboard-sanitized-write', 'http://127.0.0.1:1420/mail', undefined), false)
  assert.equal(isPermissionGranted('clipboard-sanitized-write', 'http://127.0.0.1:5173/', developmentUrl), false)
  assert.equal(isPermissionGranted('clipboard-sanitized-write', 'sandpost://other/', undefined), false)
  assert.equal(isPermissionGranted('clipboard-sanitized-write', 'https://untrusted.test/', developmentUrl), false)
  assert.equal(isPermissionGranted('clipboard-sanitized-write', undefined, developmentUrl), false)
  assert.equal(isPermissionGranted('clipboard-sanitized-write', 'not a url', developmentUrl), false)
  assert.equal(isPermissionGranted('notifications', 'sandpost://app/', undefined), true)
  assert.equal(isPermissionGranted('notifications', 'https://untrusted.test/', developmentUrl), false)
  for (const permission of ['clipboard-read', 'media', 'geolocation', 'openExternal']) {
    assert.equal(isPermissionGranted(permission, 'sandpost://app/', developmentUrl), false)
  }
})

test('asset resolver contains paths, serves SPA routes, and follows only internal files', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'sandpost-assets-'))
  const outside = mkdtempSync(path.join(os.tmpdir(), 'sandpost-outside-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }) })
  writeFileSync(path.join(root, 'index.html'), '<main>app</main>')
  mkdirSync(path.join(root, 'assets'))
  writeFileSync(path.join(root, 'assets', 'app.js'), 'app')
  writeFileSync(path.join(outside, 'secret.js'), 'secret')
  symlinkSync(path.join(outside, 'secret.js'), path.join(root, 'escape.js'))

  assert.equal(resolveAsset(root, '/assets/app.js'), path.join(realpathSync(root), 'assets', 'app.js'))
  assert.equal(resolveAsset(root, '/mail/message-id'), path.join(realpathSync(root), 'index.html'))
  assert.equal(resolveAsset(root, '/missing.js'), null)
  assert.equal(resolveAsset(root, '/%2e%2e/secret.js'), null)
  assert.equal(resolveAsset(root, '/escape.js'), null)
  assert.equal(resolveAsset(root, '/%'), null)
  assert.equal(contentType('/assets/app.js'), 'text/javascript; charset=utf-8')
})
