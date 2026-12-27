import { log } from '../../logging/app-log'
import type { RegisterChannel } from './channel'

const REPORTS_PER_MINUTE = 20

/**
 * Register the channel that receives the interface's own errors. A failure that repeats is recorded a
 * limited number of times each minute.
 */
export function registerLogChannels(register: RegisterChannel): void {
  let minute = 0
  let reports = 0
  register('logs:report', (_context, message: unknown, stack: unknown) => {
    const current = Math.floor(Date.now() / 60_000)
    if (current !== minute) [minute, reports] = [current, 0]
    if (reports++ >= REPORTS_PER_MINUTE) return
    log.warn('interface', typeof message === 'string' ? message : 'Unknown error', {}, typeof stack === 'string' ? stack : undefined)
  })
}
