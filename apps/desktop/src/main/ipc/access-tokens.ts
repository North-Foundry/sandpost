import type { RegisterChannel } from './channel'

/**
 * Register the caller's own access tokens and the address of the MCP endpoint.
 */
export function registerAccessTokenChannels(register: RegisterChannel): void {
  register('access-tokens:server', ({ runtime }) => runtime.mcpServerGet())
  register('access-tokens:list', ({ runtime }) => runtime.accessTokensList())
  register('access-tokens:create', ({ runtime }, input: unknown) => runtime.accessTokenCreate(input))
  register('access-tokens:delete', ({ runtime }, id: string) => runtime.accessTokenDelete(id))
}
