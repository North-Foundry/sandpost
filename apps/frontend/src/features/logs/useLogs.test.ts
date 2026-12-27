import { effectScope, nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LogEntry, LogPage } from '@/api/logs'
import { useLogs } from './useLogs'

const files = [
  { date: '2026-12-27', hour: 14, source: 'app' as const, bytes: 1 },
  { date: '2026-12-27', hour: 14, source: 'runtime' as const, bytes: 1 },
  { date: '2026-12-26', hour: 9, source: 'runtime' as const, bytes: 1 }
]

/**
 * Build a page holding entries at these positions.
 */
function page(positions: number[], older: number | null = null): LogPage {
  return { entries: positions.map((position) => ({ position }) as LogEntry), older }
}

/**
 * Run the page's logic over a client whose pages each test chooses.
 */
function setup() {
  const entries = vi.fn(async (_query: unknown): Promise<LogPage> => page([2, 1], 1))
  const overview = vi.fn(async () => ({ enabled: true, files, crashes: [] }))
  const scope = effectScope()
  const logs = scope.run(() => useLogs({ overview, entries }))!
  return { entries, overview, logs, scope }
}

/**
 * Let watchers and answers settle.
 */
async function settle(): Promise<void> {
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

afterEach(() => vi.useRealTimers())

describe('log page', () => {
  it('starts from the newest hour and lists each day and hour once', async () => {
    const { entries, logs } = setup()
    await logs.refresh()
    expect(logs.dates.value).toEqual(['2026-12-27', '2026-12-26'])
    expect(logs.hours.value).toEqual([14])
    expect(entries.mock.calls.at(-1)?.[0]).toMatchObject({ date: '2026-12-27', hour: 14, source: undefined, levels: undefined })
  })

  it('moves to an hour that exists when the day changes, and filters', async () => {
    const { entries, logs } = setup()
    await logs.refresh()
    logs.date.value = '2026-12-26'
    logs.levels.value = 'warnings'
    await settle()
    expect(entries.mock.calls.at(-1)?.[0]).toMatchObject({ date: '2026-12-26', hour: 9, levels: ['error', 'warn'] })
  })

  it('appends older entries from the cursor', async () => {
    const { entries, logs } = setup()
    await logs.refresh()
    entries.mockResolvedValue(page([0]))
    await logs.loadOlder()
    expect(entries.mock.calls.at(-1)?.[0]).toMatchObject({ before: 1 })
    expect(logs.entries.value.map((entry) => entry.position)).toEqual([2, 1, 0])
    expect(logs.hasOlder.value).toBe(false)
  })

  it('ignores an answer that a later choice has overtaken', async () => {
    const { entries, logs } = setup()
    await logs.refresh()
    let answer = (_page: LogPage): void => {}
    entries.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))
    logs.source.value = 'app'
    await nextTick()
    entries.mockResolvedValue(page([7]))
    logs.source.value = 'runtime'
    await settle()
    answer(page([9]))
    await settle()
    expect(logs.entries.value.map((entry) => entry.position)).toEqual([7])
  })

  it('searches after typing pauses', async () => {
    vi.useFakeTimers()
    const { entries, logs } = setup()
    await logs.refresh()
    const before = entries.mock.calls.length
    logs.text.value = 'lo'
    await nextTick()
    logs.text.value = 'locked '
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    expect(entries.mock.calls.length).toBe(before + 1)
    expect(entries.mock.calls.at(-1)?.[0]).toMatchObject({ text: 'locked' })
  })
})
