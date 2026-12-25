import type { RegisterChannel } from './channel.js'

/**
 * Register SMTP Outbounds, the routing actions that use them and their deliveries.
 */
export function registerOutboundChannels(register: RegisterChannel): void {
  register('admin:outbound:policy', ({ runtime }) => runtime.outboundPolicy())
  register('admin:outbound:list', ({ runtime }) => runtime.outboundList())
  register('admin:outbound:get', ({ runtime }, id: string) => runtime.outboundGet(id))
  register('admin:outbound:create', ({ runtime }, input: unknown) => runtime.outboundCreate(input))
  register('admin:outbound:update', ({ runtime }, id: string, input: unknown) => runtime.outboundUpdate(id, input))
  register('admin:outbound:enabled', ({ runtime }, id: string, enabled: boolean) => runtime.outboundSetEnabled(id, enabled))
  register('admin:outbound:delete', ({ runtime }, id: string) => runtime.outboundDelete(id))
  register('admin:outbound:test', ({ runtime }, id: string) => runtime.outboundTest(id))
  register('admin:outbound:test-draft', ({ runtime }, input: unknown, id: string | null) => (
    runtime.outboundTestDraft(input, id)
  ))

  register('admin:routing:list', ({ runtime }, scopeId: string) => runtime.routingList(scopeId))
  register('admin:routing:create', ({ runtime }, scopeId: string, input: unknown) => runtime.routingCreate(scopeId, input))
  register('admin:routing:update', ({ runtime }, id: string, input: unknown) => runtime.routingUpdate(id, input))
  register('admin:routing:delete', ({ runtime }, id: string) => runtime.routingDelete(id))

  register('admin:deliveries:list', ({ runtime }, options?: unknown) => runtime.deliveriesList(options ?? {}))
  register('admin:deliveries:get', ({ runtime }, id: string) => runtime.deliveryGet(id))
  register('admin:deliveries:retry', ({ runtime }, id: string) => runtime.deliveryRetry(id))
  register('admin:deliveries:message', ({ runtime }, messageId: string) => runtime.messageDeliveries(messageId))
}
