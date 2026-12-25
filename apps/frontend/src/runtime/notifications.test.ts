import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import type { SandpostClient } from '@/api/contracts'
import { createMailNotifier, NOTIFICATIONS_STORAGE_KEY, notificationObstacle, useNotificationSetting } from './notifications'

const stored = new Map<string, string>()

/**
 * Record notifications instead of showing them.
 */
class RecordedNotification {
  static permission: NotificationPermission = 'granted'
  static requestPermission = vi.fn(async () => RecordedNotification.permission)
  static shown: RecordedNotification[] = []
  onclick: (() => void) | null = null
  close = vi.fn()

  /**
   * Keep what would have been shown.
   */
  constructor(readonly title: string, readonly options: NotificationOptions) { RecordedNotification.shown.push(this) }
}

/**
 * Stand in for the page, optionally inside the desktop app.
 */
function stubPage(page: Record<string, unknown> = {}): void {
  vi.stubGlobal('window', { isSecureContext: true, focus: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), ...page })
}

/**
 * Build a notifier over messages named after their identifiers; `gone` cannot be read.
 */
function createNotifier() {
  const open = vi.fn()
  const get = vi.fn(async (id: string) => {
    if (id === 'gone') throw new Error('Not found')
    return { id, from: ['Ada <ada@example.test>'], subject: id === 'untitled' ? '' : `Subject ${id}` }
  })
  const notifier = createMailNotifier({ messages: { get } } as unknown as SandpostClient, { open })

  /**
   * Deliver one message event for each identifier.
   */
  const receive = (...identifiers: string[]) => identifiers.forEach((id, sequence) => notifier.receive({ type: 'message', id, sequence }))
  return { notifier, open, get, receive }
}

beforeEach(() => {
  vi.useFakeTimers()
  stored.clear()
  stored.set(NOTIFICATIONS_STORAGE_KEY, 'true')
  RecordedNotification.shown = []
  RecordedNotification.permission = 'granted'
  RecordedNotification.requestPermission.mockClear()
  vi.stubGlobal('Notification', RecordedNotification)
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null })
  vi.stubGlobal('navigator', { userAgent: 'Desktop' })
  stubPage()
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('mail notifications', () => {
  it('announces sender and subject and opens the clicked message', async () => {
    const show = vi.fn(async () => {})
    stubPage({ sandpost: { window: { show } } })
    const { open, receive } = createNotifier()
    receive('one', 'untitled')
    await vi.runAllTimersAsync()
    expect(RecordedNotification.shown.map(({ title, options }) => [title, options.body, options.tag])).toEqual([
      ['Ada', 'Subject one', 'one'], ['Ada', '(no subject)', 'untitled'],
    ])
    expect(RecordedNotification.shown[0]!.options.icon).toBeUndefined()
    RecordedNotification.shown[0]!.onclick!()
    expect(show).toHaveBeenCalledOnce()
    expect(open).toHaveBeenCalledWith('one')
  })

  it('announces many messages arrived together once and opens the Inbox', async () => {
    const { get, open, receive } = createNotifier()
    receive('a', 'b', 'b', 'c', 'd')
    await vi.runAllTimersAsync()
    expect(RecordedNotification.shown.map(({ options }) => options.body)).toEqual(['4 new emails'])
    expect(RecordedNotification.shown[0]!.options.icon).toContain('sandpost-notification.png')
    expect(get).not.toHaveBeenCalled()
    RecordedNotification.shown[0]!.onclick!()
    expect(open).toHaveBeenCalledWith(null)
  })

  it('ignores other events and messages that can no longer be read', async () => {
    const { notifier, receive } = createNotifier()
    notifier.receive({ type: 'resync' })
    receive('gone')
    await vi.runAllTimersAsync()
    expect(RecordedNotification.shown).toEqual([])
  })

  it('announces nothing after signing out, even for a message being read', async () => {
    const { notifier, receive } = createNotifier()
    receive('one')
    vi.advanceTimersByTime(1_000)
    notifier.stop()
    receive('two')
    await vi.runAllTimersAsync()
    expect(RecordedNotification.shown).toEqual([])
  })

  it('needs the permission and the preference, which only the desktop app has on from the start', async () => {
    const { receive } = createNotifier()

    /**
     * Count what one new message shows now.
     */
    const announced = async () => {
      RecordedNotification.shown = []
      receive('one')
      await vi.runAllTimersAsync()
      return RecordedNotification.shown.length
    }
    stored.set(NOTIFICATIONS_STORAGE_KEY, 'false')
    expect(await announced()).toBe(0)
    stored.clear()
    expect(await announced()).toBe(0)
    stubPage({ sandpost: {} })
    expect(await announced()).toBe(1)
    RecordedNotification.permission = 'default'
    expect(await announced()).toBe(0)
  })

  it('names what prevents notifications', () => {
    expect(notificationObstacle()).toBeNull()
    RecordedNotification.permission = 'denied'
    expect(notificationObstacle()).toBe('blocked')
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 16)' })
    expect(notificationObstacle()).toBe('unsupported')
    stubPage({ isSecureContext: false })
    expect(notificationObstacle()).toBe('insecure')
  })
})

describe('notification setting', () => {
  it('leaves the choice open only in browsers that could show notifications, until any answer', async () => {
    const scope = effectScope()

    /**
     * Read the setting as after loading the page again with nothing saved.
     */
    const load = () => scope.run(() => useNotificationSetting())!
    RecordedNotification.permission = 'default'
    const accepted = load()
    expect(accepted.undecided.value).toBe(true)
    RecordedNotification.requestPermission.mockImplementationOnce(async () => RecordedNotification.permission = 'granted')
    await accepted.setEnabled(true)
    expect([accepted.undecided.value, accepted.enabled.value]).toEqual([false, true])

    RecordedNotification.permission = 'default'
    const declined = load()
    await declined.setEnabled(false)
    expect([declined.undecided.value, declined.enabled.value]).toEqual([false, false])

    // The browser's own question was closed without an answer: the permission stays `default`.
    const dismissed = load()
    await dismissed.setEnabled(true)
    expect([dismissed.undecided.value, dismissed.enabled.value]).toEqual([false, false])

    RecordedNotification.permission = 'denied'
    expect(load().undecided.value).toBe(false)
    RecordedNotification.permission = 'granted'
    stubPage({ sandpost: {} })
    const desktop = load()
    expect([desktop.undecided.value, desktop.enabled.value]).toEqual([false, true])
    scope.stop()
  })

  it('asks the permission when turned on and stays off when it is refused', async () => {
    const scope = effectScope()
    RecordedNotification.permission = 'default'
    const setting = scope.run(() => useNotificationSetting())!
    expect(setting.enabled.value).toBe(false)

    RecordedNotification.requestPermission.mockImplementationOnce(async () => RecordedNotification.permission = 'granted')
    await setting.setEnabled(true)
    expect(setting.enabled.value).toBe(true)
    await setting.setEnabled(false)
    expect(setting.enabled.value).toBe(false)

    RecordedNotification.permission = 'default'
    const refused = scope.run(() => useNotificationSetting())!
    RecordedNotification.requestPermission.mockImplementationOnce(async () => RecordedNotification.permission = 'denied')
    await refused.setEnabled(true)
    expect(refused.enabled.value).toBe(false)
    expect(refused.obstacle.value).toBe('blocked')
    scope.stop()
  })
})
