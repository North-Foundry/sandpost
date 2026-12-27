import type { SandpostAdminClient, SpamEngineDetails, SpamEngineVersion } from '@/api/contracts'

/**
 * Where the simulated engine reads the user's rules.
 */
const RULES = '/Users/demo/Sandpost/spamassassin/rules'

/**
 * The simulated engine before anything is downloaded.
 */
const INITIAL: SpamEngineDetails = {
  id: 'spamassassin',
  name: 'SpamAssassin',
  homepage: 'https://spamassassin.apache.org/',
  license: 'Apache-2.0',
  enabled: false,
  version: null,
  versions: [
    { version: '4.0.3', available: { revision: 1, size: 7_714_677 }, installed: null, installation: null },
    { version: '4.0.2', available: { revision: 1, size: 7_581_512 }, installed: null, installation: null }
  ],
  defaultRules: true,
  defaultRulesOptional: false,
  rules: []
}

/**
 * Derive what depends on the downloaded versions, using the newest one when the chosen one is gone.
 */
function settle(engine: SpamEngineDetails): void {
  const versions = engine.versions.filter(({ installed }) => installed).map(({ version }) => version)
  if (engine.version === null || !versions.includes(engine.version)) engine.version = versions[0] ?? null
  engine.enabled &&= engine.version !== null
  engine.defaultRulesOptional = engine.version !== null
  engine.rules = versions.length === 0
    ? []
    : [
      { version: null, directory: RULES, files: ['local.cf'], used: true },
      { version: '4', directory: `${RULES}/4`, files: [], used: true },
      ...versions.map((version) => ({ version, directory: `${RULES}/${version}`, files: [], used: version === engine.version }))
    ]
}

/**
 * Move the installation of a version one step further.
 */
function advance(engine: SpamEngineDetails, version: SpamEngineVersion): void {
  const { installation, available } = version
  if (installation?.stage === 'downloading') {
    const received = Math.min(installation.total, installation.received + installation.total / 4)
    version.installation = installation.received === installation.total
      ? { stage: 'extracting' }
      : { ...installation, received }
  }
  else if (installation?.stage === 'extracting') version.installation = { stage: 'starting' }
  else if (installation?.stage === 'starting') {
    Object.assign(version, { installation: null, available: null, installed: available })
    engine.enabled ||= engine.version === null
    settle(engine)
  }
}

/**
 * An in-memory spam engine whose downloads advance each time the list is read.
 */
export function createMockSpamEngines(requireOwner: () => void): Pick<SandpostAdminClient, 'spam'> {
  const engine = structuredClone(INITIAL)

  /**
   * Find the engine for an Owner.
   */
  const find = (id: string): SpamEngineDetails => {
    requireOwner()
    if (id !== engine.id) throw new Error('Spam engine not found')
    return engine
  }

  /**
   * Find one of its versions for an Owner.
   */
  const findVersion = (id: string, version: string): SpamEngineVersion => {
    const found = find(id).versions.find((candidate) => candidate.version === version)
    if (!found) throw new Error('Spam engine version not found')
    return found
  }

  /**
   * Return the versions the supplied test accepts to their initial state.
   */
  const reset = (accepts: (version: string) => boolean): SpamEngineDetails => {
    engine.versions = engine.versions.map((version, index) => accepts(version.version) ? structuredClone(INITIAL.versions[index]) : version)
    settle(engine)
    return structuredClone(engine)
  }

  return {
    spam: {
      /**
       * List the engine after advancing its installations.
       */
      async list() {
        requireOwner()
        engine.versions.forEach((version) => { advance(engine, version) })
        return [structuredClone(engine)]
      },

      /**
       * Save the choices about the engine.
       */
      async update(id, { version, ...settings }) {
        Object.assign(find(id), settings, version ? { version } : {})
        settle(engine)
        return structuredClone(engine)
      },

      /**
       * Start a simulated download.
       */
      async install(id, version) {
        const found = findVersion(id, version)
        found.installation = { stage: 'downloading', received: 0, total: found.available?.size ?? 0 }
        return structuredClone(engine)
      },

      /**
       * Delete every version.
       */
      async remove(id) {
        find(id)
        return reset(() => true)
      },

      /**
       * Delete one version.
       */
      async removeVersion(id, version) {
        findVersion(id, version)
        return reset((candidate) => candidate === version)
      },

      /**
       * Accept every rule.
       */
      async validateRules(id, version) {
        findVersion(id, version)
        return { valid: true, problems: [] }
      }
    }
  }
}
