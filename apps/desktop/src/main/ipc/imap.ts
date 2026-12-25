import type { RegisterChannel } from './channel.js'

/**
 * Register the caller's own IMAP accounts and their account-local folders.
 */
export function registerImapChannels(register: RegisterChannel): void {
  register('imap:server', ({ runtime }) => runtime.imapServerGet())

  register('imap:accounts:list', ({ runtime }) => runtime.imapAccountsList())
  register('imap:accounts:get', ({ runtime }, id: string) => runtime.imapAccountGet(id))
  register('imap:accounts:create', ({ runtime }, input: unknown) => runtime.imapAccountCreate(input))
  register('imap:accounts:update', ({ runtime }, id: string, input: unknown) => runtime.imapAccountUpdate(id, input))
  register('imap:accounts:delete', ({ runtime }, id: string) => runtime.imapAccountDelete(id))
  register('imap:accounts:regenerate', ({ runtime }, id: string) => runtime.imapAccountRegenerate(id))
  register('imap:accounts:restore', ({ runtime }, id: string) => runtime.imapAccountRestore(id))

  register('imap:folders:create', ({ runtime }, accountId: string, input: unknown) => (
    runtime.imapFolderCreate(accountId, input)
  ))
  register('imap:folders:update', ({ runtime }, accountId: string, folderId: string, input: unknown) => (
    runtime.imapFolderUpdate(accountId, folderId, input)
  ))
  register('imap:folders:delete', ({ runtime }, accountId: string, folderId: string) => (
    runtime.imapFolderDelete(accountId, folderId)
  ))
}
