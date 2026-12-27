/**
 * Program that wrote a log: the Rust runtime, or the desktop app around it.
 */
export type LogSource = 'runtime' | 'app'

export type LogLevel = 'error' | 'warn' | 'info' | 'debug' | 'trace'

/**
 * An hour on the clock of the computer that runs Sandpost.
 */
export interface LogHour {
  /**
   * Day as `2026-12-27`.
   */
  date: string,
  hour: number
}

/**
 * One hour's log of one source.
 */
export interface LogFile extends LogHour {
  source: LogSource,
  bytes: number
}

export type CrashKind = 'panic' | 'unclean-exit' | 'uncaught-error' | 'window-crash'

/**
 * The last crash of a source, until an owner dismisses it.
 */
export interface LogCrash extends LogHour {
  source: LogSource,
  kind: CrashKind,

  /**
   * When it was noticed, with that computer's offset.
   */
  noticed: string,
  message: string,
  version: string
}

export interface LogOverview {
  /**
   * False when the configuration writes no log files.
   */
  enabled: boolean,

  /**
   * Newest first.
   */
  files: LogFile[],
  crashes: LogCrash[]
}

export interface LogEntry {
  /**
   * Position in the hour, oldest first; it stays the same while entries are added.
   */
  position: number,
  source: LogSource,

  /**
   * Instant as written, with that computer's offset.
   */
  time: string,
  level: LogLevel,
  target: string,
  message: string,

  /**
   * Causes and stack trace; empty when there are none.
   */
  details: string
}

export interface LogQuery extends LogHour {
  /**
   * Both when absent.
   */
  source?: LogSource,

  /**
   * All when absent.
   */
  levels?: LogLevel[],
  text?: string,
  before?: number
}

export interface LogPage {
  /**
   * Newest first.
   */
  entries: LogEntry[],

  /**
   * The `before` of the next page; null when there are no older entries.
   */
  older: number | null
}

/**
 * A report as it would be downloaded, without personal data.
 */
export interface LogReport {
  version: string,
  system: string,
  files: {
    name: string,
    bytes: number,
    text: string,

    /**
     * Whether `text` is only the end of the file.
     */
    shortened: boolean
  }[]
}

/**
 * Encode the levels as the server reads them.
 */
export function logQueryWire({ levels, ...query }: LogQuery): Record<string, string | number | undefined> {
  return { ...query, levels: levels?.join(',') }
}

/**
 * Write an entry as it is in the file, to paste it elsewhere.
 */
export function logEntryText({ time, level, target, message, details }: LogEntry): string {
  return [`${time} ${level.toUpperCase()} [${target}] ${message}`, ...details ? details.split('\n').map((line) => `    ${line}`) : []].join('\n')
}

/**
 * Name the file saved when an hour's log is downloaded.
 */
export function logFileName({ date, hour, source }: Omit<LogFile, 'bytes'>): string {
  return `sandpost-${date}-${String(hour).padStart(2, '0')}-${source}.log`
}
