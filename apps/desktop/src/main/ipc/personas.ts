import type { RegisterChannel } from './channel.js'
import type { PageOptions } from './runtime.js'

/**
 * Register the caller's Personas with their mail and executions.
 */
export function registerPersonaChannels(register: RegisterChannel): void {
  register('personas:list', ({ runtime }) => runtime.personasList())
  register('personas:get', ({ runtime }, id: string) => runtime.personaGet(id))
  register('personas:create', ({ runtime }, input: unknown) => runtime.personaCreate(input))
  register('personas:update', ({ runtime }, id: string, input: unknown) => runtime.personaUpdate(id, input))
  register('personas:enabled', ({ runtime }, id: string, enabled: boolean) => runtime.personaSetEnabled(id, enabled))
  register('personas:delete', ({ runtime }, id: string) => runtime.personaDelete(id))
  register('personas:validate', ({ runtime }, script: string) => runtime.personaValidate(script))

  register('personas:messages', ({ runtime }, id: string, options?: PageOptions) => (
    runtime.personaMessages(id, options?.before, options?.limit, options?.query)
  ))
  register('personas:executions', ({ runtime }, id: string, options?: PageOptions) => (
    runtime.personaExecutions(id, options?.before, options?.limit)
  ))
  register('personas:execution', ({ runtime }, id: string, executionId: string) => runtime.personaExecution(id, executionId))
}
