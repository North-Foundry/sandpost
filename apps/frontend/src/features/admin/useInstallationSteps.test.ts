import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { SpamEngineVersion } from '@/api/contracts'
import { useInstallationSteps } from './useInstallationSteps'

const release = { revision: 1, size: 100 }

/**
 * Build a version with the supplied installation, downloaded or not.
 */
function version(installation: SpamEngineVersion['installation'], installed = false): SpamEngineVersion {
  return { version: '1', available: release, installed: installed ? release : null, installation }
}

/**
 * Follow a version that can be replaced, starting with none loaded.
 */
function setup() {
  const current = ref<SpamEngineVersion | null>(null)
  const scope = effectScope()
  const steps = scope.run(() => useInstallationSteps(current))!

  /**
   * Replace the version as an answer from the server would.
   */
  const receive = async (next: SpamEngineVersion) => { current.value = next; await nextTick() }
  return { steps, receive, scope }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('installation steps', () => {
  it('shows every step of an installation that ends at once, then closes', async () => {
    const { steps, receive, scope } = setup()
    await receive(version(null))
    expect(steps.open.value).toBe(false)
    await receive(version({ stage: 'downloading', received: 50, total: 100 }))
    expect(steps.percentage.value).toBe(35)
    await receive(version(null, true))
    const seen = [steps.step.value]
    for (let count = 0; count < 3; count += 1) {
      expect(steps.shown.value?.installed).toBeNull()
      await vi.advanceTimersByTimeAsync(500)
      seen.push(steps.step.value)
    }
    expect(seen).toEqual(['downloading', 'extracting', 'starting', 'ready'])
    expect(steps.percentage.value).toBe(100)
    expect(steps.shown.value?.installed).toEqual(release)
    await vi.advanceTimersByTimeAsync(1000)
    expect(steps.open.value).toBe(false)
    scope.stop()
  })

  it('goes on while the version is read again and again', async () => {
    const { steps, receive, scope } = setup()
    await receive(version(null))
    await receive(version({ stage: 'downloading', received: 0, total: 100 }))
    for (let count = 0; count < 4; count += 1) {
      await receive(version({ stage: 'starting' }))
      await vi.advanceTimersByTimeAsync(300)
    }
    expect(steps.step.value).toBe('starting')
    scope.stop()
  })

  it('stops on the step that failed and starts again from the first', async () => {
    const { steps, receive, scope } = setup()
    await receive(version(null))
    await receive(version({ stage: 'downloading', received: 0, total: 100 }))
    await receive(version({ stage: 'failed', reason: 'start' }))
    expect(steps.failure.value).toBeNull()
    await vi.advanceTimersByTimeAsync(5000)
    expect([steps.step.value, steps.failure.value, steps.open.value, steps.busy.value]).toEqual(['starting', 'start', true, false])
    await receive(version({ stage: 'downloading', received: 0, total: 100 }))
    expect([steps.step.value, steps.failure.value, steps.busy.value]).toEqual(['downloading', null, true])
    scope.stop()
  })

  it('opens on the current step, and stays closed for a version already installed', async () => {
    const halfway = setup()
    await halfway.receive(version({ stage: 'starting' }))
    expect([halfway.steps.open.value, halfway.steps.step.value]).toEqual([true, 'starting'])
    halfway.scope.stop()
    const installed = setup()
    await installed.receive(version(null, true))
    expect(installed.steps.open.value).toBe(false)
    installed.scope.stop()
  })
})
