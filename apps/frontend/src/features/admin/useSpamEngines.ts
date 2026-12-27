import { onScopeDispose, ref, type Ref } from 'vue'
import type { SandpostAdminClient, SpamEngineDetails } from '@/api/contracts'
import { isInstalling } from '@/api/spamEngines'

/**
 * How often an installation in progress is read again, in milliseconds.
 */
const REFRESH_INTERVAL = 500

/**
 * The spam engines of the installation, kept current while one is being installed.
 */
export interface SpamEngines {
  engines: Ref<SpamEngineDetails[]>,

  /**
   * The first load has not finished yet.
   */
  loading: Ref<boolean>,

  /**
   * What went wrong with the last load.
   */
  failure: Ref<unknown>,
  load: () => Promise<void>,

  /**
   * Put an engine returned by a change in place.
   */
  replace: (engine: SpamEngineDetails) => void
}

/**
 * Load the engines and follow installations until the page closes.
 */
export function useSpamEngines(client: Pick<SandpostAdminClient['spam'], 'list'>): SpamEngines {
  const engines = ref<SpamEngineDetails[]>([])
  const loading = ref(true)
  const failure = ref<unknown>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  let request = 0
  let closed = false

  /**
   * Read the list again later if an installation is in progress.
   */
  function follow(): void {
    clearTimeout(timer)
    if (!closed && engines.value.some(isInstalling)) timer = setTimeout(() => void load(), REFRESH_INTERVAL)
  }

  /**
   * Read the list, ignoring an answer that a later change has overtaken.
   */
  async function load(): Promise<void> {
    const current = ++request
    try {
      const loaded = await client.list()
      if (current !== request) return
      engines.value = loaded
      failure.value = null
    }
    catch (error) {
      if (current !== request) return
      failure.value = error
    }
    loading.value = false
    follow()
  }

  /**
   * Replace one engine and follow the installation it may have started.
   */
  function replace(engine: SpamEngineDetails): void {
    request += 1
    engines.value = engines.value.map((candidate) => candidate.id === engine.id ? engine : candidate)
    follow()
  }

  onScopeDispose(() => {
    closed = true
    request += 1
    clearTimeout(timer)
  })

  return { engines, loading, failure, load, replace }
}
