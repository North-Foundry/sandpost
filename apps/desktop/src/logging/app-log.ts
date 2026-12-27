import { appendFileSync, mkdirSync } from 'node:fs'
import { appendFile, mkdir, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { formatEntry, type LogLevel, type LogValues } from './entry'

const WRITE_INTERVAL = 200
const MOST_WAITING = 5000
const LARGEST_FILE = 20 * 1024 * 1024
const LEVELS: readonly LogLevel[] = ['ERROR', 'WARN', 'INFO', 'DEBUG']

/**
 * An entry waiting for the disk, with the hour that decides its file.
 */
interface Waiting {
  hour: string
  level: LogLevel
  text: string
}

/**
 * Name an instant's file without its extension, relative to the log directory.
 */
export function hourPath(instant: Date): string {
  const [year, month, day, hour] = [instant.getFullYear(), instant.getMonth() + 1, instant.getDate(), instant.getHours()]
    .map((value, index) => String(value).padStart(index === 0 ? 4 : 2, '0'))
  return path.join(year, month, day, `${hour}-app`)
}

/**
 * The log of the app's Node.js processes, beside the runtime's. Entries wait in memory and are written
 * together, without blocking, so windows and mail never wait for the disk. The runtime deletes old
 * files of both.
 */
export class AppLog {
  private waiting: Waiting[] = []
  private dropped = 0
  private directory: string | null | undefined

  /** How many of the levels are written; all until the setting is known. */
  private kept = LEVELS.length
  private timer: NodeJS.Timeout | undefined
  private writing: Promise<void> | undefined

  /**
   * Where files go; undefined until it is known, null when the configuration wants none.
   */
  get location(): string | null | undefined {
    return this.directory
  }

  /**
   * Start writing in a directory, beginning with what was logged so far. The level is the runtime's, so
   * that one setting decides for both logs: null writes nothing, `TRACE` everything.
   */
  open(directory: string | null, level: string | null = 'DEBUG'): void {
    this.directory = directory
    this.kept = level === 'TRACE' ? LEVELS.length : LEVELS.indexOf(level as LogLevel) + 1
    this.waiting = this.waiting.filter((entry) => this.keeps(entry.level))
    if (directory === null) this.waiting = []
    else this.schedule()
  }

  /**
   * Record a detail useful only to investigate.
   */
  debug(target: string, message: string, values: LogValues = {}): void { this.add('DEBUG', target, message, values) }

  /**
   * Record something that happened as it should.
   */
  info(target: string, message: string, values: LogValues = {}): void { this.add('INFO', target, message, values) }

  /**
   * Record something unusual, with the error behind it if there is one.
   */
  warn(target: string, message: string, values: LogValues = {}, error?: unknown): void { this.add('WARN', target, message, values, error) }

  /**
   * Record a failure with its stack, on the console too.
   */
  error(target: string, message: string, error?: unknown, values: LogValues = {}): void {
    console.error(message, error ?? '')
    this.add('ERROR', target, message, values, error)
  }

  /**
   * Record why the process is about to end. This is the only blocking write: nothing could follow it.
   */
  fatal(target: string, message: string, error: unknown, fallbackDirectory: string): void {
    this.error(target, message, error)
    if (this.directory === undefined) this.directory = fallbackDirectory
    if (this.directory === null) return
    clearTimeout(this.timer)
    this.timer = undefined
    try {
      for (const [hour, text] of byHour(this.waiting.splice(0))) {
        const file = path.join(this.directory, `${hour}.log`)
        mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
        appendFileSync(file, text, { mode: 0o600 })
      }
    } catch (failure) { console.error('Sandpost cannot write its log:', failure) }
  }

  /**
   * Write what is waiting, before a normal exit.
   */
  async close(): Promise<void> {
    clearTimeout(this.timer)
    this.timer = undefined
    await this.writing
    await this.write()
  }

  /**
   * Report whether the setting wants a level.
   */
  private keeps(level: LogLevel): boolean { return LEVELS.indexOf(level) < this.kept }

  /**
   * Queue an entry; a full queue drops it and counts it.
   */
  private add(level: LogLevel, target: string, message: string, values: LogValues, error?: unknown): void {
    if (this.directory === null || !this.keeps(level)) return
    if (this.waiting.length >= MOST_WAITING) {
      this.dropped += 1
      return
    }
    const now = new Date()
    this.waiting.push({ hour: hourPath(now), level, text: formatEntry(now, level, target, message, { ...values, process: process.pid }, error) })
    this.schedule()
  }

  /**
   * Write shortly, unless a write is already planned.
   */
  private schedule(): void {
    if (!this.directory || this.timer || this.writing) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.writing = this.write().finally(() => {
        this.writing = undefined
        if (this.waiting.length) this.schedule()
      })
    }, WRITE_INTERVAL)
    // A process with nothing else to do may end.
    this.timer.unref()
  }

  /**
   * Append everything waiting with one write for each hour. A failure loses entries, never the app.
   */
  private async write(): Promise<void> {
    const directory = this.directory
    if (!directory) return
    const entries = this.waiting.splice(0)
    if (this.dropped) {
      const now = new Date()
      entries.push({ hour: hourPath(now), level: 'WARN', text: formatEntry(now, 'WARN', 'log', `${this.dropped} log entries were dropped: too many at once`, {}) })
      this.dropped = 0
    }
    try {
      for (const [hour, text] of byHour(entries)) {
        const file = path.join(directory, hour)
        await mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
        await appendFile(await openPart(file), text, { mode: 0o600 })
      }
    } catch (error) { console.error('Sandpost cannot write its log:', error) }
  }
}

/**
 * Join the entries of each hour, keeping their order.
 */
function byHour(entries: Waiting[]): Map<string, string> {
  const texts = new Map<string, string>()
  for (const { hour, text } of entries) texts.set(hour, (texts.get(hour) ?? '') + text)
  return texts
}

/**
 * Choose the hour's newest file, or the next one when that is full.
 */
async function openPart(base: string): Promise<string> {
  const name = path.basename(base)
  const parts = (await readdir(path.dirname(base)))
    .map((file) => file === `${name}.log` ? 1 : Number(new RegExp(`^${name}\\.(\\d+)\\.log$`).exec(file)?.[1] ?? 0))
  const newest = Math.max(1, ...parts)
  const file = partPath(base, newest)
  const size = await stat(file).then((found) => found.size, () => 0)
  return size >= LARGEST_FILE ? partPath(base, newest + 1) : file
}

/**
 * Name one part of an hour.
 */
function partPath(base: string, part: number): string {
  return part === 1 ? `${base}.log` : `${base}.${part}.log`
}

/**
 * The log of this process.
 */
export const log = new AppLog()
