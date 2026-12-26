import type { WebContents } from 'electron'
import type { RegisterChannel } from './channel'

/**
 * Register setup, sign-in, the services still waiting for their address and the live event
 * subscription, which ends with the session.
 */
export function registerSessionChannels(register: RegisterChannel, subscribers: Map<WebContents, number>): void {
  register('instance-status', ({ runtime }) => runtime.instanceStatus())
  register('setup', ({ runtime }, input: unknown) => runtime.setup(input))
  register('login', ({ runtime }, input: unknown) => runtime.login(input))
  register('session', ({ runtime }) => runtime.session())
  register('logout', ({ runtime, sender }) => {
    subscribers.delete(sender)
    return runtime.logout()
  })
  register('listener-problems', ({ runtime }) => runtime.listenerProblems())

  register('events:subscribe', async ({ runtime, sender }) => {
    if (!await runtime.session()) throw new Error('Authentication required')
    subscribers.set(sender, (subscribers.get(sender) ?? 0) + 1)
  })
  register('events:unsubscribe', ({ sender }) => {
    const count = subscribers.get(sender) ?? 0
    if (count <= 1) subscribers.delete(sender)
    else subscribers.set(sender, count - 1)
  })
}
