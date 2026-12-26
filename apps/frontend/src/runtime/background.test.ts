import { afterEach, expect, test, vi } from 'vitest'
import type { BackgroundState } from '@/api/desktop'
import { useBackgroundSetting } from './background'

afterEach(() => { vi.unstubAllGlobals() })

test('browsers have nothing to choose', async () => {
  vi.stubGlobal('window', {})
  const { state, setKeepRunning } = useBackgroundSetting()
  await setKeepRunning(false)
  expect(state.value).toBeNull()
})

test('the setting shows what the desktop app reports', async () => {
  let saved: BackgroundState = { keepRunning: true }
  vi.stubGlobal('window', { sandpost: { background: {
    get: async () => saved,
    setKeepRunning: async (enabled: boolean) => (saved = { ...saved, keepRunning: enabled }),
  } } })
  const { state, setKeepRunning } = useBackgroundSetting()
  await vi.waitFor(() => expect(state.value).toEqual({ keepRunning: true }))
  await setKeepRunning(false)
  expect(state.value).toEqual({ keepRunning: false })
})

test('a choice that cannot be saved leaves the previous one on show', async () => {
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('window', { sandpost: { background: {
    get: async () => ({ keepRunning: true }),
    setKeepRunning: async () => { throw new Error('disk full') },
  } } })
  const { state, setKeepRunning } = useBackgroundSetting()
  await vi.waitFor(() => expect(state.value).not.toBeNull())
  await setKeepRunning(false)
  expect(state.value).toEqual({ keepRunning: true })
  expect(report).toHaveBeenCalled()
})
