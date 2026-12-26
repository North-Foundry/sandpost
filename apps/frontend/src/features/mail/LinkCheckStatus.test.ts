import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import type { LinkCheckReport } from '@/api/contracts'
import { i18n } from '@/i18n'
import LinkCheckStatus from './LinkCheckStatus.vue'

const unchecked: LinkCheckReport = {
  running: false,
  checkedAt: null,
  urls: ['https://example.com/'],
  links: [],
  summary: { total: 0 }
} as unknown as LinkCheckReport

/**
 * Render the status of a message whose links were never checked.
 */
function render(properties: { running: boolean, error: string }): Promise<string> {
  return renderToString(createSSRApp(LinkCheckStatus, { report: unchecked, now: 0, ...properties }).use(i18n))
}

describe('LinkCheckStatus', () => {
  it('explains why the first check failed and still offers another one', async () => {
    const html = await render({ running: false, error: 'The check could not start.' })
    expect(html).toMatch(/role="alert"[^>]*>The check could not start\.</)
    expect(html).toContain('<button')
  })

  it('shows only the button before the first check', async () => {
    const html = await render({ running: false, error: '' })
    expect(html).not.toContain('role="alert"')
    expect(html).toContain('<button')
  })

  it('shows only the progress while the first check runs', async () => {
    const html = await render({ running: true, error: '' })
    expect(html).toContain('role="status"')
    expect(html).not.toContain('<button')
  })
})
