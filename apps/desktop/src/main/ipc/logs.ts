import { log } from '../../logging/app-log'
import { issueAddress } from '../../../../frontend/src/features/logs/issue'
import type { RegisterChannel } from './channel'

const REPORTS_PER_MINUTE = 20

const LONGEST_ISSUE = 2000

/**
 * Register the log files, and the channel that receives the interface's own errors: a failure that
 * repeats is recorded a limited number of times each minute.
 */
export function registerLogChannels(register: RegisterChannel, openPage: (address: string) => Promise<void>): void {
  register('admin:logs:overview', ({ runtime }) => runtime.logsOverview())
  register('admin:logs:entries', ({ runtime }, input: unknown) => runtime.logsEntries(input))
  register('admin:logs:file', ({ runtime }, input: unknown) => runtime.logsFile(input))
  register('admin:logs:report', ({ runtime }, input: unknown) => runtime.logsReport(input))
  register('admin:logs:report-archive', ({ runtime }, input: unknown) => runtime.logsReportArchive(input))
  register('admin:logs:dismiss-crash', ({ runtime }, source: unknown) => runtime.logsDismissCrash(source))

  // The page is always the project's own form: the window chooses only the text in it.
  register('admin:logs:open-issue', async (_context, input: unknown) => {
    const { title, body } = (input ?? {}) as Record<string, unknown>
    if (typeof title !== 'string' || typeof body !== 'string' || title.length + body.length > LONGEST_ISSUE) throw new TypeError('Invalid issue')
    await openPage(issueAddress({ title, body }))
  })

  let minute = 0
  let reports = 0
  register('logs:report', (_context, message: unknown, stack: unknown) => {
    const current = Math.floor(Date.now() / 60_000)
    if (current !== minute) [minute, reports] = [current, 0]
    if (reports++ >= REPORTS_PER_MINUTE) return
    log.warn('interface', typeof message === 'string' ? message : 'Unknown error', {}, typeof stack === 'string' ? stack : undefined)
  })
}
