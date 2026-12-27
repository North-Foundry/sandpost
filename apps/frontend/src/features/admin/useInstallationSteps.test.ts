import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { SpamEngineDetails } from '@/api/contracts'
import { useInstallationSteps } from './useInstallationSteps'

const release = { version: '1', revision: 1, size: 100 }

/**
 * Build an engine with the supplied installation, installed or not.
 */
function engine(installation: SpamEngineDetails['installation'], installed = false): SpamEngineDetails {
  return {
    id: 'engine', name: 'Engine', homepage: 'https://example.test', license: 'MIT', available: release,
    installed: installed ? release : null, enabled: installed, defaultRules: true, defaultRulesOptional: false,
    rules: null, installation
  }
}

/**
 * Follow an engine that can be replaced, starting with none loaded.
 */
function setup() {
  const current = ref<SpamEngineDetails | null>(null)
  const scope = effectScope()
  const steps = scope.run(() => useInstallationSteps(current))!

  /**
   * Replace the engine as an answer from the server would.
   */
  const receive = async (next: SpamEngineDetails) => { current.value = next; await nextTick() }
  return { steps, receive, scope }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('installation steps', () => {
  it('shows every step of an installation that ends at once, then closes', async () => {
    const { steps, receive, scope } = setup()
    await receive(engine(null))
    expect(steps.open.value).toBe(false)
    await receive(engine({ stage: 'downloading', received: 50, total: 100 }))
    expect(steps.percentage.value).toBe(35)
    await receive(engine(null, true))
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

  it('goes on while the engine is read again and again', async () => {
    const { steps, receive, scope } = setup()
    await receive(engine(null))
    await receive(engine({ stage: 'downloading', received: 0, total: 100 }))
    for (let count = 0; count < 4; count += 1) {
      await receive(engine({ stage: 'starting' }))
      await vi.advanceTimersByTimeAsync(300)
    }
    expect(steps.step.value).toBe('starting')
    scope.stop()
  })

  it('stops on the step that failed and starts again from the first', async () => {
    const { steps, receive, scope } = setup()
    await receive(engine(null))
    await receive(engine({ stage: 'downloading', received: 0, total: 100 }))
    await receive(engine({ stage: 'failed', reason: 'start' }))
    expect(steps.failure.value).toBeNull()
    await vi.advanceTimersByTimeAsync(5000)
    expect([steps.step.value, steps.failure.value, steps.open.value, steps.busy.value]).toEqual(['starting', 'start', true, false])
    await receive(engine({ stage: 'downloading', received: 0, total: 100 }))
    expect([steps.step.value, steps.failure.value, steps.busy.value]).toEqual(['downloading', null, true])
    scope.stop()
  })

  it('opens on the current step, and stays closed for an engine already installed', async () => {
    const halfway = setup()
    await halfway.receive(engine({ stage: 'starting' }))
    expect([halfway.steps.open.value, halfway.steps.step.value]).toEqual([true, 'starting'])
    halfway.scope.stop()
    const installed = setup()
    await installed.receive(engine(null, true))
    expect(installed.steps.open.value).toBe(false)
    installed.scope.stop()
  })
})
