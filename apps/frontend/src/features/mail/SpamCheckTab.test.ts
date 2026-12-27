import { createSSRApp, defineComponent, h, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it, vi } from 'vitest'
import type { ActiveSpamEngine, SpamCheck } from '@/api/contracts'
import { i18n } from '@/i18n'
import { MOCK_SPAM_CHECK } from '@/mocks/spam'
import SpamCheckTab from './SpamCheckTab.vue'

const harness = vi.hoisted(() => ({
  messages: { spamEngines: vi.fn(), spamCheck: vi.fn() },
  owner: true
}))

vi.mock('@/runtime/client', () => ({
  /**
   * Expose the client double configured by the test.
   */
  useSandpostClient: () => ({ messages: harness.messages })
}))
vi.mock('@/features/shell/workspace', () => ({
  /**
   * Expose the role configured by the test.
   */
  useWorkspace: () => ({ canAdminister: ref(harness.owner) })
}))
vi.mock('vue-router', () => ({
  RouterLink: defineComponent({
    props: { to: { type: Object, required: true } },
    /**
     * Show the name of the destination.
     */
    setup: (props, { slots }) => () => h('a', { 'data-route': props.to.name }, slots.default?.())
  })
}))

/**
 * Render the tab once its requests have been answered.
 */
function render(engines: ActiveSpamEngine[], owner: boolean): Promise<string> {
  harness.owner = owner
  harness.messages.spamEngines.mockResolvedValue(engines)
  const app = createSSRApp(SpamCheckTab, { messageId: 'mail' }).use(i18n)
  app.mixin({
    /**
     * Let the answers of the client doubles arrive before each component is rendered.
     */
    async serverPrefetch() { await new Promise((resolve) => { setTimeout(resolve) }) }
  })
  return renderToString(app)
}

describe('SpamCheckTab', () => {
  it('leads an Owner without engines to the page that installs one', async () => {
    const html = await render([], true)
    expect(html).toContain('No spam engine')
    expect(html).toContain('data-route="admin-spam"')
  })

  it('only tells other users that there is no engine', async () => {
    const html = await render([], false)
    expect(html).toContain('No spam engine')
    expect(html).not.toContain('data-route')
    expect(html).not.toContain('Download')
  })

  it('shows every engine on its own, so a broken one leaves the others alone', async () => {
    harness.messages.spamCheck.mockImplementation(async (_: string, engine: string): Promise<SpamCheck> => {
      if (engine === 'broken') throw new Error('the engine stopped')
      return MOCK_SPAM_CHECK
    })
    const html = await render([{ id: 'spamassassin', name: 'SpamAssassin', version: '4.0.3' }, { id: 'broken', name: 'Broken', version: '1' }], true)
    expect(harness.messages.spamCheck.mock.calls).toEqual([['mail', 'spamassassin'], ['mail', 'broken']])
    expect(html).toContain('MISSING_DATE')
    expect(html).toContain('Broken 1 could not check this message.')
    expect(html.match(/role="alert"/g)).toHaveLength(1)
  })
})
