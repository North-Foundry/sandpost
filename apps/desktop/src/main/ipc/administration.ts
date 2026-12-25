import type { RegisterChannel } from './channel.js'

/**
 * Register scopes, their assignments, users and query validation.
 */
export function registerAdministrationChannels(register: RegisterChannel): void {
  register('admin:scopes:list', ({ runtime }) => runtime.scopesList())
  register('admin:scopes:save', ({ runtime }, input: unknown) => runtime.scopeSave(input))
  register('admin:scopes:delete', ({ runtime }, id: string) => runtime.scopeDelete(id))
  register('admin:scopes:preview', ({ runtime }, input: unknown) => runtime.scopePreview(input))

  // The bridge names the scope first; the runtime takes the user first.
  register('admin:scopes:assignments', ({ runtime }, scopeId: string) => runtime.scopeAssignmentsList(scopeId))
  register('admin:scopes:assign', ({ runtime }, scopeId: string, userId: string) => runtime.scopeAssign(userId, scopeId))
  register('admin:scopes:unassign', ({ runtime }, scopeId: string, userId: string) => (
    runtime.scopeAssignmentRemove(userId, scopeId)
  ))

  register('admin:users:list', ({ runtime }) => runtime.usersList())
  register('admin:users:create', ({ runtime }, input: unknown) => runtime.userCreate(input))
  register('admin:users:update', ({ runtime }, id: string, input: unknown) => runtime.userUpdate(id, input))
  register('admin:users:delete', ({ runtime }, id: string) => runtime.userDelete(id))

  register('admin:query:validate', ({ runtime }, query: string) => runtime.queryValidate(query))
}
