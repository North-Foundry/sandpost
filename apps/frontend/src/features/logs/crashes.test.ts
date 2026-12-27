import { nextTick, ref } from 'vue'
import { expect, test, vi } from 'vitest'
import type { LogCrash } from '@/api/logs'
import { createCrashes } from './crashes'
import { issueAddress, problemIssue } from './issue'

const crash: LogCrash = { source: 'app', kind: 'window-crash', date: '2026-12-27', hour: 14, noticed: '2026-12-27T14:06:00+01:00', message: 'oom', version: '1' }

test('only owners read the crashes, and a dismissed one goes away', async () => {
  const owner = ref(false)
  const overview = vi.fn(async () => ({ enabled: true, files: [], crashes: [crash] }))
  const dismissCrash = vi.fn(async () => {})
  const { crashes, dismiss } = createCrashes({ overview, dismissCrash }, owner)
  expect(overview).not.toHaveBeenCalled()

  owner.value = true
  await nextTick()
  await vi.waitFor(() => expect(crashes.value).toHaveLength(1))
  await dismiss(crashes.value[0])
  expect(dismissCrash).toHaveBeenCalledWith('app')
  expect(crashes.value).toEqual([])
})

test('an issue names only the version and the system', () => {
  const address = new URL(issueAddress(problemIssue({ version: '1.2.3', system: 'macos aarch64' })))
  expect(address.origin + address.pathname).toBe('https://github.com/North-Foundry/sandpost/issues/new')
  expect(address.searchParams.get('body')).toContain('Sandpost 1.2.3 on macos aarch64')
})
