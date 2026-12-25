import { computed, ref } from 'vue'
import { StorageSerializers, useEventListener, useStorage } from '@vueuse/core'
import type { MessageDetail, SandpostClient, SandpostEvent } from '@/api/contracts'
import notificationIcon from '@/assets/sandpost-notification.png'
import { i18n } from '@/i18n'
import { sendersLabel } from '@/utils/format'

/**
 * Where this device remembers whether new mail is announced. Unset, the desktop app announces it and a
 * browser asks the user once: any answer is saved here, so the question never comes back.
 */
export const NOTIFICATIONS_STORAGE_KEY = 'sandpost.notifications'

/**
 * Mail arriving within this time of the first message is announced together.
 */
const GATHERING_TIME = 1_000

/**
 * More messages than this, arrived together, become one notification with their count.
 */
const INDIVIDUAL_LIMIT = 3

/**
 * What stands between the user and notifications, if anything.
 */
export type NotificationObstacle = 'unsupported' | 'insecure' | 'blocked' | null

/**
 * Find why notifications cannot be shown. Browsers offer them only over HTTPS or on localhost, and
 * those on Android refuse the ones a page creates by itself.
 */
export function notificationObstacle(): NotificationObstacle {
  if (!window.isSecureContext) return 'insecure'
  if (typeof Notification === 'undefined' || /Android/.test(navigator.userAgent)) return 'unsupported'
  return Notification.permission === 'denied' ? 'blocked' : null
}

/**
 * Report whether the interface runs in the desktop app, where notifications need no question and are on
 * from the start.
 */
function inDesktopApp(): boolean {
  return window.sandpost !== undefined
}

/**
 * Report whether new mail should be announced now, reading what the settings last saved.
 */
function wantsNotifications(): boolean {
  if (notificationObstacle() || Notification.permission !== 'granted') return false
  return (localStorage.getItem(NOTIFICATIONS_STORAGE_KEY) ?? String(inDesktopApp())) === 'true'
}

/**
 * The user's choice about notifications, for the settings and for the question asked in browsers: whether
 * they are on, whether the user still has to choose, what prevents them, and how to change them.
 */
export function useNotificationSetting() {
  const desktop = inDesktopApp()
  const wanted = useStorage<boolean | null>(NOTIFICATIONS_STORAGE_KEY, null, undefined, {
    serializer: StorageSerializers.boolean,
    writeDefaults: false,
  })
  const obstacle = ref(notificationObstacle())
  const granted = ref(false)

  /**
   * Read the permission again, as the user can change it outside the page.
   */
  function refresh(): void {
    obstacle.value = notificationObstacle()
    granted.value = obstacle.value === null && Notification.permission === 'granted'
  }
  refresh()
  useEventListener(window, 'focus', refresh)

  /**
   * Turn notifications on or off, asking the browser's permission the first time. Refusing or dismissing
   * the browser's own question turns them off.
   */
  async function setEnabled(enabled: boolean): Promise<void> {
    if (enabled && !granted.value) await Notification.requestPermission()
    refresh()
    wanted.value = enabled && granted.value
  }

  return {
    enabled: computed(() => (wanted.value ?? desktop) && granted.value),
    undecided: computed(() => !desktop && wanted.value === null && obstacle.value === null),
    obstacle,
    setEnabled,
  }
}

interface MailNotifierOptions {
  /**
   * Show the message whose notification was clicked, or the Inbox for several messages.
   */
  open(messageIdentifier: string | null): void
}

/**
 * Announce new mail with system notifications. The server sends message events only for mail the
 * signed-in user can read, so every one of them is announced.
 */
export function createMailNotifier(client: SandpostClient, options: MailNotifierOptions) {
  let gathered: string[] = []
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false

  /**
   * Show one notification. Tabs of the same browser share its tag, so they replace it instead of
   * repeating it. In a browser it carries Sandpost's icon, which the desktop app's notifications already have.
   */
  function show(title: string, body: string, tag: string, messageIdentifier: string | null): void {
    const notification = new Notification(title, {
      body,
      tag,
      lang: i18n.global.locale.value,
      icon: inDesktopApp() ? undefined : notificationIcon,
    })
    notification.onclick = () => {
      notification.close()
      if (stopped) return
      window.focus()
      window.sandpost?.window?.show().catch((error: unknown) => console.error('Window not shown:', error))
      options.open(messageIdentifier)
    }
  }

  /**
   * Announce the gathered messages, one by one or as a count.
   */
  async function announce(): Promise<void> {
    const identifiers = gathered
    gathered = []
    timer = null
    if (!wantsNotifications()) return

    if (identifiers.length > INDIVIDUAL_LIMIT) {
      const count = new Intl.NumberFormat(i18n.global.locale.value).format(identifiers.length)
      show('Sandpost', i18n.global.t('mail.notification.several', { count }), identifiers.at(-1)!, null)
      return
    }

    const messages = await Promise.allSettled(identifiers.map((identifier) => client.messages.get(identifier)))
    if (stopped) return
    // A message that can no longer be read, for example already deleted, is not announced.
    const readable = messages.filter((result): result is PromiseFulfilledResult<MessageDetail> => result.status === 'fulfilled')
    for (const { value: message } of readable) {
      show(sendersLabel(message.from), message.subject || i18n.global.t('mail.detail.noSubject'), message.id, message.id)
    }
  }

  return {
    /**
     * Take an application event, announcing it if it is a new message.
     */
    receive(event: SandpostEvent): void {
      if (stopped || event.type !== 'message' || gathered.includes(event.id)) return
      gathered.push(event.id)
      timer ??= setTimeout(() => {
        announce().catch((error: unknown) => console.error('Notification not shown:', error))
      }, GATHERING_TIME)
    },

    /**
     * Announce nothing more, as after signing out.
     */
    stop(): void {
      stopped = true
      if (timer) clearTimeout(timer)
    },
  }
}
