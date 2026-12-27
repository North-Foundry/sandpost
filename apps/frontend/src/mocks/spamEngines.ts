import type { SandpostAdminClient, SpamEngineDetails } from '@/api/contracts'

/**
 * The only package of the simulated catalog.
 */
const RELEASE = { version: '4.0.3', revision: 1, size: 7_714_879 }

/**
 * In-memory spam engines whose download advances each time the list is read.
 */
export function createMockSpamEngines(requireOwner: () => void): Pick<SandpostAdminClient, 'spam'> {
  const engine: SpamEngineDetails = {
    id: 'spamassassin',
    name: 'SpamAssassin',
    homepage: 'https://spamassassin.apache.org/',
    license: 'Apache-2.0',
    available: RELEASE,
    installed: null,
    enabled: false,
    defaultRules: true,
    defaultRulesOptional: false,
    rules: null,
    installation: null
  }

  /**
   * Move an installation one step further.
   */
  const advance = (): void => {
    const { installation, available } = engine
    if (installation?.stage === 'downloading') {
      const received = Math.min(installation.total, installation.received + installation.total / 4)
      engine.installation = installation.received === installation.total
        ? { stage: 'extracting' }
        : { ...installation, received }
    }
    else if (installation?.stage === 'extracting') engine.installation = { stage: 'starting' }
    else if (installation?.stage === 'starting') {
      Object.assign(engine, {
        installation: null,
        available: null,
        installed: available,
        enabled: true,
        defaultRulesOptional: true,
        rules: { directory: '/Users/demo/Sandpost/spamassassin/rules', files: ['local.cf'] }
      })
    }
  }

  return {
    spam: {
      /**
       * List the only engine after advancing its installation.
       */
      async list() {
        requireOwner()
        advance()
        return [structuredClone(engine)]
      },

      /**
       * Save the choices about the engine.
       */
      async update(_id, settings) {
        requireOwner()
        Object.assign(engine, settings)
        return structuredClone(engine)
      },

      /**
       * Start the simulated download.
       */
      async install() {
        requireOwner()
        engine.installation = { stage: 'downloading', received: 0, total: engine.available?.size ?? 0 }
        return structuredClone(engine)
      },

      /**
       * Return the engine to its initial state.
       */
      async remove() {
        requireOwner()
        Object.assign(engine, { available: RELEASE, installed: null, enabled: false, rules: null, installation: null, defaultRulesOptional: false })
        return structuredClone(engine)
      },

      /**
       * Accept every rule.
       */
      async validateRules() {
        requireOwner()
        return { valid: true, problems: [] }
      }
    }
  }
}
