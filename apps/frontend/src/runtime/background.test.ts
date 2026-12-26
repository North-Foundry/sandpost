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
  let saved: BackgroundState = { keepRunning: true, loginStart: 'off', loginNeedsApproval: false, welcomed: false }
  vi.stubGlobal('window', Object.assign(new EventTarget(), { sandpost: { background: {
    get: async () => saved,
    setKeepRunning: async (enabled: boolean) => (saved = { ...saved, keepRunning: enabled }),
  } } }))
  const { state, setKeepRunning } = useBackgroundSetting()
  await vi.waitFor(() => expect(state.value).toEqual({ keepRunning: true, loginStart: 'off', loginNeedsApproval: false, welcomed: false }))
  await setKeepRunning(false)
  expect(state.value).toEqual({ keepRunning: false, loginStart: 'off', loginNeedsApproval: false, welcomed: false })
})

test('coming back to the app shows a login item changed in System Settings', async () => {
  let loginNeedsApproval = true
  const target = Object.assign(new EventTarget(), { sandpost: { background: {
    get: async () => ({ keepRunning: true, loginStart: 'window', loginNeedsApproval, welcomed: false }),
  } } })
  vi.stubGlobal('window', target)
  const { state } = useBackgroundSetting()
  await vi.waitFor(() => expect(state.value?.loginNeedsApproval).toBe(true))
  loginNeedsApproval = false
  target.dispatchEvent(new Event('focus'))
  await vi.waitFor(() => expect(state.value?.loginNeedsApproval).toBe(false))
})

test('only the known choices about login reach the desktop app', async () => {
  const chosen: string[] = []
  vi.stubGlobal('window', Object.assign(new EventTarget(), { sandpost: { background: {
    get: async () => null,
    setLoginStart: async (choice: string) => { chosen.push(choice); return null },
  } } }))
  const { chooseLoginStart } = useBackgroundSetting()
  for (const value of ['window', undefined, '', 'background', 'off']) await chooseLoginStart(value)
  expect(chosen).toEqual(['window', 'background', 'off'])
})

test('a choice that cannot be saved leaves the previous one on show', async () => {
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('window', Object.assign(new EventTarget(), { sandpost: { background: {
    get: async () => ({ keepRunning: true, loginStart: 'off', loginNeedsApproval: false, welcomed: false }),
    setKeepRunning: async () => { throw new Error('disk full') },
  } } }))
  const { state, setKeepRunning } = useBackgroundSetting()
  await vi.waitFor(() => expect(state.value).not.toBeNull())
  await setKeepRunning(false)
  expect(state.value).toEqual({ keepRunning: true, loginStart: 'off', loginNeedsApproval: false, welcomed: false })
  expect(report).toHaveBeenCalled()
})
