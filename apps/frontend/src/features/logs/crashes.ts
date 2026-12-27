import { inject, ref, watch, type InjectionKey, type Ref } from 'vue'
import type { SandpostAdminClient } from '@/api/contracts'
import type { LogCrash } from '@/api/logs'

/**
 * Crashes that owners have not dismissed.
 */
export interface Crashes {
  crashes: Ref<LogCrash[]>,

  /**
   * Forget a crash for every owner, so that its logs age like the others.
   */
  dismiss: (crash: LogCrash) => Promise<void>
}

export const crashesKey: InjectionKey<Crashes> = Symbol('Crashes')

/**
 * Read the crashes once, as soon as the user turns out to be an owner. A failure shows nothing: the log
 * page reports its own.
 */
export function createCrashes(client: Pick<SandpostAdminClient['logs'], 'overview' | 'dismissCrash'>, isOwner: Ref<boolean>): Crashes {
  const crashes = ref<LogCrash[]>([])

  watch(isOwner, async (owner) => {
    if (!owner) { crashes.value = []; return }
    const loaded = await client.overview().then((overview) => overview.crashes, () => [])
    if (isOwner.value) crashes.value = loaded
  }, { immediate: true })

  return {
    crashes,

    /**
     * Forget a crash and take its notice away.
     */
    async dismiss(crash) {
      await client.dismissCrash(crash.source)
      crashes.value = crashes.value.filter((candidate) => candidate !== crash)
    }
  }
}

/**
 * Return the crashes read by the shell.
 */
export function useCrashes(): Crashes {
  const crashes = inject(crashesKey)
  if (!crashes) throw new Error('Crashes were not provided')
  return crashes
}
