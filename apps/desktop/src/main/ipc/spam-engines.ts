import type { WireSpamEngineDetails } from '../../../../frontend/src/api/spamEngines'
import type { RegisterChannel } from './channel'

/**
 * Register the administration of spam engines.
 */
export function registerSpamEngineChannels(register: RegisterChannel, openFolder: (path: string) => Promise<void>): void {
  register('admin:spam:list', ({ runtime }) => runtime.spamEnginesList())
  register('admin:spam:update', ({ runtime }, id: string, input: unknown) => runtime.spamEngineUpdate(id, input))
  register('admin:spam:install', ({ runtime }, id: string, version: string) => runtime.spamEngineInstall(id, version))
  register('admin:spam:remove', ({ runtime }, id: string) => runtime.spamEngineRemove(id))
  register('admin:spam:remove-version', ({ runtime }, id: string, version: string) => runtime.spamEngineRemoveVersion(id, version))
  register('admin:spam:validate-rules', ({ runtime }, id: string, version: string) => runtime.spamEngineValidateRules(id, version))

  // The folder comes from the server, never from the window, so a page cannot open any other.
  register('admin:spam:open-rules', async ({ runtime }, id: string, version: string | null) => {
    const engines = await runtime.spamEnginesList() as WireSpamEngineDetails[]
    const rules = engines.find((engine) => engine.id === id)?.rules.find((folder) => folder.version === version)
    if (!rules) throw new Error('This engine has no rules folder')
    await openFolder(rules.directory)
  })
}
