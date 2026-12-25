import type { RegisterChannel } from './channel.js'

/**
 * Register the SMTP server details and the accesses applications send mail with.
 */
export function registerSmtpChannels(register: RegisterChannel): void {
  register('admin:smtp:server:get', ({ runtime }) => runtime.smtpServerGet())
  register('admin:smtp:accesses:list', ({ runtime }) => runtime.smtpAccessesList())
  register('admin:smtp:accesses:create', ({ runtime }, input: unknown) => runtime.smtpAccessCreate(input))
  register('admin:smtp:accesses:regenerate', ({ runtime }, id: string) => runtime.smtpAccessRegenerate(id))
  register('admin:smtp:accesses:update', ({ runtime }, id: string, input: unknown) => runtime.smtpAccessUpdate(id, input))
  register('admin:smtp:accesses:delete', ({ runtime }, id: string) => runtime.smtpAccessDelete(id))
}
