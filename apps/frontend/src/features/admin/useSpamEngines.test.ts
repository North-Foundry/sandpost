import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import type { SpamEngineDetails, SpamEngineInstallation } from '@/api/contracts'
import { useSpamEngines } from './useSpamEngines'

/**
 * Build an engine whose only version has the supplied installation.
 */
function engine(installation: SpamEngineInstallation | null = null): SpamEngineDetails {
  return {
    id: 'engine', name: 'Engine', homepage: 'https://example.test', license: 'MIT', enabled: false, version: null,
    versions: [{ version: '1', available: null, installed: null, installation }],
    defaultRules: true, defaultRulesOptional: false, rules: []
  }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('spam engines', () => {
  it('reads the list again only while an installation is in progress', async () => {
    const list = vi.fn()
      .mockResolvedValueOnce([engine()])
      .mockResolvedValueOnce([engine({ stage: 'starting' })])
      .mockResolvedValue([engine({ stage: 'failed', reason: 'download' })])
    const scope = effectScope()
    const { engines, loading, load, replace } = scope.run(() => useSpamEngines({ list }))!
    await load()
    expect(loading.value).toBe(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(list).toHaveBeenCalledTimes(1)

    replace(engine({ stage: 'extracting' }))
    await vi.advanceTimersByTimeAsync(5000)
    expect(list).toHaveBeenCalledTimes(3)
    expect(engines.value[0]?.versions[0]?.installation).toEqual({ stage: 'failed', reason: 'download' })
    scope.stop()
  })

  it('keeps following an installation after a failed request and stops with the page', async () => {
    const list = vi.fn()
      .mockResolvedValueOnce([engine({ stage: 'extracting' })])
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue([engine({ stage: 'extracting' })])
    const scope = effectScope()
    const { failure, load } = scope.run(() => useSpamEngines({ list }))!
    await load()
    await vi.advanceTimersByTimeAsync(500)
    expect(failure.value).toBeInstanceOf(Error)
    await vi.advanceTimersByTimeAsync(500)
    expect(failure.value).toBeNull()
    scope.stop()
    const calls = list.mock.calls.length
    await vi.advanceTimersByTimeAsync(5000)
    expect(list).toHaveBeenCalledTimes(calls)
  })
})
