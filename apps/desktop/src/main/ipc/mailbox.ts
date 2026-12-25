import type { RegisterChannel } from './channel.js'
import type { PageOptions } from './runtime.js'

/**
 * Register the places mail is organized in: inboxes, Smart Folders, Web folders and Trash.
 */
export function registerMailboxChannels(register: RegisterChannel): void {
  register('inboxes:list', ({ runtime }) => runtime.inboxesList())
  register('inboxes:create', ({ runtime }, name: string, address: string) => runtime.inboxCreate(name, address))

  register('views:list', ({ runtime }) => runtime.viewsList())
  register('views:save', ({ runtime }, input: unknown) => runtime.viewSave(input))
  register('views:delete', ({ runtime }, id: string) => runtime.viewDelete(id))

  register('folders:list', ({ runtime }) => runtime.foldersList())
  register('folders:create', ({ runtime }, input: unknown) => runtime.folderCreate(input))
  register('folders:update', ({ runtime }, id: string, input: unknown) => runtime.folderUpdate(id, input))
  register('folders:delete', ({ runtime }, id: string) => runtime.folderDelete(id))
  register('folders:messages', ({ runtime }, id: string, options?: PageOptions) => (
    runtime.folderMessages(id, options?.before, options?.limit, options?.query)
  ))

  register('trash:messages', ({ runtime }, options?: PageOptions) => (
    runtime.trashMessages(options?.before, options?.limit, options?.query)
  ))
  register('trash:empty', ({ runtime }) => runtime.trashEmpty())
}
