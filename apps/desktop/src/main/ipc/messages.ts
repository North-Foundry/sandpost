import type { RegisterChannel } from './channel'
import type { PageOptions } from './runtime'

/**
 * Register reading, checking and changing messages; raw content leaves as plain bytes.
 */
export function registerMessageChannels(register: RegisterChannel): void {
  register('messages:list', ({ runtime }, options?: PageOptions & { inboxId?: string, viewId?: string }) => (
    runtime.messagesList(options?.before, options?.limit, options?.inboxId, options?.viewId, options?.query)
  ))
  register('messages:search', ({ runtime }, query: string, before?: number, limit?: number) => (
    runtime.messagesSearch(query, before, limit)
  ))
  register('messages:get', ({ runtime }, id: string) => runtime.messageGet(id))
  register('messages:raw', async ({ runtime }, id: string) => new Uint8Array(await runtime.messageRaw(id)))
  register('messages:attachment', async ({ runtime }, id: string, index: number) => (
    new Uint8Array(await runtime.messageAttachment(id, index))
  ))

  register('messages:html-check', ({ runtime }, id: string) => runtime.messageHtmlCheck(id))
  register('messages:spam-engines', ({ runtime }, id: string) => runtime.messageSpamEngines(id))
  register('messages:spam-check', ({ runtime }, id: string, engineId: string) => runtime.messageSpamCheck(id, engineId))
  register('messages:link-check', ({ runtime }, id: string) => runtime.messageLinkCheck(id))
  register('messages:link-check:start', ({ runtime }, id: string) => runtime.messageLinkCheckStart(id))
  register('messages:check-links', ({ runtime }, input: unknown) => runtime.messagesLinkCheck(input))

  register('messages:seen', ({ runtime }, input: unknown) => runtime.messagesSetSeen(input))
  register('messages:flags', ({ runtime }, input: unknown) => runtime.messagesSetFlags(input))
  register('messages:copy', ({ runtime }, input: unknown) => runtime.messagesCopy(input))
  register('messages:move', ({ runtime }, input: unknown) => runtime.messagesMove(input))
  register('messages:trash', ({ runtime }, input: unknown) => runtime.messagesTrash(input))
  register('messages:delete', ({ runtime }, id: string) => runtime.messageDelete(id))
}
