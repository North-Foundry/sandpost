import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { onTestFinished, test, vi } from 'vitest'
import { AppLog, hourPath } from '../src/logging/app-log'
import { deleteOldDumps, recordCrash } from '../src/logging/crash'
import { formatEntry, localTime } from '../src/logging/entry'

/**
 * Create a directory deleted after the test.
 */
function temporaryDirectory(): string {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'sandpost-log-'))
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }))
  return directory
}

/**
 * Silence the console, which repeats errors.
 */
function quietConsole() {
  const printed = vi.spyOn(console, 'error').mockImplementation(() => {})
  onTestFinished(() => printed.mockRestore())
  return printed
}

test('entries have the format of the runtime log', () => {
  const instant = new Date(2026, 11, 27, 14, 32, 8, 412)
  const line = formatEntry(instant, 'WARN', 'ipc', 'call failed', { channel: 'login', reason: 'not now', absent: undefined })
  assert.equal(line, `${localTime(instant)} WARN [ipc] call failed channel=login reason="not now"\n`)
  assert.match(localTime(instant), /^2026-12-27T14:32:08\.412[+-]\d\d:\d\d$/)
})

test('text from outside cannot forge an entry nor show the details of an address', () => {
  const error = new Error('first\n2026-12-27T00:00:00.000+00:00 INFO [main] forged \u001b[31m https://user:pass@example.test/reset?token=abc', { cause: new Error('refused') })
  const lines = formatEntry(new Date(), 'ERROR', 'main', 'failed', {}, error).trimEnd().split('\n')
  assert.ok(lines.length > 3)
  for (const line of lines.slice(1)) assert.ok(line.startsWith('    '), line)
  const text = lines.join('\n')
  assert.ok(text.includes('https://example.test/…'))
  assert.ok(text.includes('caused by: Error: refused'))
  for (const hidden of ['token', 'pass@', '\u001b']) assert.ok(!text.includes(hidden), hidden)
})

test('entries wait for the directory and reach the file of their hour in order', async () => {
  const directory = temporaryDirectory()
  const log = new AppLog()
  log.info('main', 'first')
  log.open(directory)
  log.info('main', 'second')
  const file = path.join(directory, `${hourPath(new Date())}.log`)
  await log.close()
  assert.match(readFileSync(file, 'utf8'), /first .*\n.*second /)
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)
})

test('entries are written shortly without being asked', async () => {
  const directory = temporaryDirectory()
  const log = new AppLog()
  log.open(directory)
  log.info('main', 'written by itself')
  await vi.waitFor(() => assert.ok(existsSync(path.join(directory, `${hourPath(new Date())}.log`))), { timeout: 3000 })
  await log.close()
})

test('a full hour continues in another file', async () => {
  const directory = temporaryDirectory()
  const base = path.join(directory, hourPath(new Date()))
  mkdirSync(path.dirname(base), { recursive: true })
  writeFileSync(`${base}.log`, '')
  truncateSync(`${base}.log`, 20 * 1024 * 1024)
  const log = new AppLog()
  log.open(directory)
  log.info('main', 'continued')
  await log.close()
  assert.match(readFileSync(`${base}.2.log`, 'utf8'), /continued/)
})

test('a full queue drops entries and says how many', async () => {
  const directory = temporaryDirectory()
  const log = new AppLog()
  for (let index = 0; index < 5003; index += 1) log.debug('main', 'burst')
  log.open(directory)
  await log.close()
  assert.match(readFileSync(path.join(directory, `${hourPath(new Date())}.log`), 'utf8'), /3 log entries were dropped/)
})

test('only the levels the runtime keeps are written, before and after they are known', async () => {
  const directory = temporaryDirectory()
  const log = new AppLog()
  log.debug('main', 'early detail')
  log.info('main', 'early event')
  log.open(directory, 'INFO')
  log.debug('main', 'late detail')
  log.warn('main', 'late problem')
  await log.close()
  const text = readFileSync(path.join(directory, `${hourPath(new Date())}.log`), 'utf8')
  assert.match(text, /early event[^]*late problem/)
  assert.doesNotMatch(text, /detail/)
})

test('logs turned off write nothing, even for a fatal error', async () => {
  quietConsole()
  const directory = temporaryDirectory()
  const log = new AppLog()
  log.open(null)
  log.fatal('main', 'over', new Error('broken'), path.join(directory, 'logs'))
  await log.close()
  assert.ok(!existsSync(path.join(directory, 'logs')))
})

test('a fatal error is on disk at once, after what was waiting', () => {
  quietConsole()
  const directory = temporaryDirectory()
  const log = new AppLog()
  log.info('main', 'before')
  log.fatal('main', 'over', new Error('broken'), directory)
  assert.match(readFileSync(path.join(directory, `${hourPath(new Date())}.log`), 'utf8'), /before[^]*over[^]*Error: broken/)
})

test('a directory that cannot be written never throws', async () => {
  const printed = quietConsole()
  const file = path.join(temporaryDirectory(), 'file')
  writeFileSync(file, '')
  const log = new AppLog()
  log.open(file)
  log.info('main', 'lost')
  await log.close()
  assert.equal(printed.mock.calls.length, 1)
})

test('a crash is saved as the runtime reads it', () => {
  const directory = temporaryDirectory()
  recordCrash(directory, 'window-crash', 'oom', '1.2.3')
  const saved = JSON.parse(readFileSync(path.join(directory, 'crash-app.json'), 'utf8')) as Record<string, unknown>
  const now = new Date()
  assert.deepEqual({ ...saved, noticedAt: '' }, {
    source: 'app', kind: 'window-crash', hour: { date: localTime(now).slice(0, 10), hour: now.getHours() }, noticedAt: '', message: 'oom', version: '1.2.3',
  })
})

test('only old crash dumps are deleted', async () => {
  const directory = temporaryDirectory()
  mkdirSync(path.join(directory, 'completed'))
  const names = ['completed/old.dmp', 'completed/new.dmp', 'completed/old.txt']
  for (const name of names) writeFileSync(path.join(directory, name), '')
  const old = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000)
  for (const name of [names[0], names[2]]) utimesSync(path.join(directory, name), old, old)
  await deleteOldDumps(directory)
  assert.deepEqual(names.map((name) => existsSync(path.join(directory, name))), [false, true, true])
  await deleteOldDumps(path.join(directory, 'missing'))
})
