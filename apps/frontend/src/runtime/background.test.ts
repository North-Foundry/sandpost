import { afterEach, expect, test, vi } from 'vitest'
import type { BackgroundState } from '@/api/desktop'
import { useBackgroundSetting } from './background'

afterEach(() => { vi.unstubAllGlobals() })

test('browsers have nothing to choose', async () => {
  vi.stubGlobal('window', new EventTarget())
  const { state, setKeepRunning } = useBackgroundSetting()
  await setKeepRunning(false)
  expect(state.value).toBeNull()
})

test('the setting shows what the desktop app reports', async () => {
  let saved: BackgroundState = { keepRunning: true, openAtLogin: 'off' }
  vi.stubGlobal('window', Object.assign(new EventTarget(), { sandpost: { background: {
    get: async () => saved,
    setKeepRunning: async (enabled: boolean) => (saved = { ...saved, keepRunning: enabled }),
  } } }))
  const { state, setKeepRunning } = useBackgroundSetting()
  await vi.waitFor(() => expect(state.value).toEqual({ keepRunning: true, openAtLogin: 'off' }))
  await setKeepRunning(false)
  expect(state.value).toEqual({ keepRunning: false, openAtLogin: 'off' })
})

test('coming back to the app shows a login item changed in System Settings', async () => {
  let openAtLogin: BackgroundState['openAtLogin'] = 'needs-approval'
  const target = Object.assign(new EventTarget(), { sandpost: { background: {
    get: async () => ({ keepRunning: true, openAtLogin }),
  } } })
  vi.stubGlobal('window', target)
  const { state } = useBackgroundSetting()
  await vi.waitFor(() => expect(state.value?.openAtLogin).toBe('needs-approval'))
  openAtLogin = 'on'
  target.dispatchEvent(new Event('focus'))
  await vi.waitFor(() => expect(state.value?.openAtLogin).toBe('on'))
})

test('a choice that cannot be saved leaves the previous one on show', async () => {
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('window', Object.assign(new EventTarget(), { sandpost: { background: {
    get: async () => ({ keepRunning: true, openAtLogin: 'off' }),
    setKeepRunning: async () => { throw new Error('disk full') },
  } } }))
  const { state, setKeepRunning } = useBackgroundSetting()
  await vi.waitFor(() => expect(state.value).not.toBeNull())
  await setKeepRunning(false)
  expect(state.value).toEqual({ keepRunning: true, openAtLogin: 'off' })
  expect(report).toHaveBeenCalled()
})
