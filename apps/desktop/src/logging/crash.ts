import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { readdir, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { localTime, printable } from './entry'

/**
 * How the app failed, named as the runtime reads it.
 */
export type AppCrashKind = 'uncaught-error' | 'window-crash'

const DUMP_DAYS = 14

/**
 * Remember the app's last crash, which keeps the logs around it and tells Owners at the next start.
 * It is written at once, because the process may be ending.
 */
export function recordCrash(directory: string, kind: AppCrashKind, message: string, version: string): void {
  const now = new Date()
  const [date, time] = localTime(now).split('T')
  const file = path.join(directory, 'crash-app.json')
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    writeFileSync(`${file}.new`, JSON.stringify({
      source: 'app', kind, hour: { date, hour: Number(time.slice(0, 2)) }, noticedAt: localTime(now), message: printable(message), version,
    }, null, 2), { mode: 0o600 })
    renameSync(`${file}.new`, file)
  } catch (error) { console.error('The crash was not recorded:', error) }
}

/**
 * Delete the system-level crash dumps older than the logs. They stay on this computer and may hold
 * pieces of messages.
 */
export async function deleteOldDumps(directory: string, now = Date.now()): Promise<void> {
  const names = await readdir(directory, { recursive: true }).catch(() => [])
  for (const name of names.filter((candidate) => candidate.endsWith('.dmp'))) {
    const file = path.join(directory, name)
    const age = now - await stat(file).then((found) => found.mtimeMs, () => now)
    if (age > DUMP_DAYS * 24 * 60 * 60 * 1000) await rm(file, { force: true }).catch(() => {})
  }
}
