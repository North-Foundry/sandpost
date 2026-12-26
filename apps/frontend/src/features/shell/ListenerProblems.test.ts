import { createSSRApp, h, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import type { ListenerProblem, ListenerService } from '@/api/contracts'
import { i18n } from '@/i18n'
import ListenerProblems from './ListenerProblems.vue'
import { workspaceKey, type Workspace } from './workspace'

const inUse: ListenerProblem = { service: 'smtp', address: '127.0.0.1:1025', reason: 'address_in_use', error: 'SMTP listener 127.0.0.1:1025: Address already in use (os error 48)' }

/**
 * Render a page's notice over the given waiting services and return its visible text.
 */
async function render(problems: ListenerProblem[], services: ListenerService[]): Promise<string> {
  const app = createSSRApp({ render: () => h(ListenerProblems, { services }) })
  app.use(i18n)
  app.provide(workspaceKey, { listenerProblems: ref(problems) } as unknown as Workspace)
  return (await renderToString(app)).replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

describe('services waiting for their address', () => {
  it('names the service and the port instead of the system error', async () => {
    const text = await render([inUse], ['smtp', 'http'])
    expect(text).toContain('SMTP is not running')
    expect(text).toContain('Another program is using port 1025.')
    expect(text).not.toContain('os error')
  })

  it('shows only the services the page is about', async () => {
    expect(await render([inUse], ['imap'])).toBe('')
    expect(await render([], ['smtp', 'http'])).toBe('')
  })

  it('falls back to the system error when nothing better is known', async () => {
    expect(await render([{ ...inUse, service: 'http', reason: 'other', error: 'something odd' }], ['http'])).toContain('Something odd.')
  })
})
