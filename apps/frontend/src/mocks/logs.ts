import type { SandpostAdminClient } from '@/api/contracts'
import type { LogCrash, LogEntry } from '@/api/logs'

const HOUR = { date: '2026-12-27', hour: 14 }
const PAGE = 5

const ENTRIES: LogEntry[] = ([
  ['runtime', 'info', 'sandpost::lifecycle', 'runtime ready http=127.0.0.1:1080 smtp=127.0.0.1:1025', ''],
  ['app', 'info', 'main', 'window opened first=true', ''],
  ['runtime', 'debug', 'sandpost_smtp::server', 'SMTP session started session=1 peer=127.0.0.1', ''],
  ['runtime', 'info', 'sandpost::smtp_delivery', 'message stored bytes=751 recipients=1 session=1', ''],
  ['app', 'warn', 'ipc', 'slow call channel=messages:list milliseconds=1204', ''],
  ['runtime', 'error', 'sandpost_web_api::error', 'API storage operation failed error="cannot read" request=12', 'caused by: database is locked\nstack:\n  0: sandpost_web_api::error::map_application_error'],
  ['app', 'debug', 'ipc', 'call channel=session milliseconds=2', '']
] as const).map(([source, level, target, message, details], position) => ({
  position, source, level, target, message, details, time: `2026-12-27T14:0${position}:08.412+01:00`
}))

/**
 * Simulate the logs of one hour and a crash of the app.
 */
export function createMockLogs(requireOwner: () => void): Pick<SandpostAdminClient, 'logs'> {
  let crashes: LogCrash[] = [{ ...HOUR, source: 'app', kind: 'window-crash', noticed: '2026-12-27T14:06:00+01:00', message: 'oom', version: '0.6.0' }]
  const report = 'Sandpost report\n\nVersion: 0.6.0\nSystem: macos aarch64\n\nPath: ~/Sandpost\nUser: <user-1>\n'

  return {
    logs: {
      /**
       * List the simulated hour.
       */
      async overview() {
        requireOwner()
        return { enabled: true, files: (['app', 'runtime'] as const).map((source) => ({ ...HOUR, source, bytes: 4096 })), crashes: [...crashes] }
      },

      /**
       * Filter and page the simulated entries like the server.
       */
      async entries({ source, levels, text = '', before = Infinity }) {
        requireOwner()
        const found = ENTRIES.filter((entry) => entry.position < before && (!source || entry.source === source)
          && (!levels?.length || levels.includes(entry.level))
          && `${entry.message} ${entry.target} ${entry.details}`.toLowerCase().includes(text.trim().toLowerCase())).reverse()
        const entries = found.slice(0, PAGE)
        return { entries, older: found.length > PAGE ? entries.at(-1)!.position : null }
      },

      /**
       * Return the messages of a source as a file.
       */
      async file({ source }) {
        requireOwner()
        return new TextEncoder().encode(ENTRIES.filter((entry) => entry.source === source).map(({ message }) => message).join('\n'))
      },

      /**
       * Show a short report.
       */
      async report() {
        requireOwner()
        return { version: '0.6.0', system: 'macos aarch64', files: [{ name: 'report.txt', bytes: report.length, text: report, shortened: false }] }
      },

      /**
       * Return bytes in place of an archive.
       */
      async reportArchive() {
        requireOwner()
        return new TextEncoder().encode(report)
      },

      /**
       * Forget the simulated crash.
       */
      async dismissCrash(source) {
        requireOwner()
        crashes = crashes.filter((crash) => crash.source !== source)
      }
    }
  }
}
