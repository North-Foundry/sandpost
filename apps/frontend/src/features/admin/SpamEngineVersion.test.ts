import { createSSRApp, h } from 'vue'
import { describe, expect, it } from 'vitest'
import { renderToString } from 'vue/server-renderer'
import type { SpamEngineVersion } from '@/api/contracts'
import { i18n } from '@/i18n'
import { RadioGroup } from '@north-foundry/web-ui/radio-group'
import SpamEngineVersionRow from './SpamEngineVersion.vue'

const release = { revision: 1, size: 100 }

/**
 * Render the row of a version inside the choice it belongs to.
 */
function render(version: Partial<SpamEngineVersion>, props: Record<string, unknown> = {}): Promise<string> {
  const row = h(SpamEngineVersionRow, {
    name: 'Engine', version: { version: '4.0.3', available: null, installed: null, installation: null, ...version },
    used: false, enabled: true, checking: false, first: false, problems: null, disabled: false, ...props
  })
  return renderToString(createSSRApp(() => h(RadioGroup, { modelValue: props.used ? '4.0.3' : null }, () => row)).use(i18n))
}

describe('SpamEngineVersion', () => {
  it('can be chosen only once it is downloaded', async () => {
    const missing = await render({ available: release })
    expect(missing).toMatch(/<button[^>]*role="radio"[^>]* disabled[ >]/)
    expect(missing).toContain('aria-label="Download: Engine 4.0.3"')
    expect(missing).not.toContain('aria-label="Remove Engine 4.0.3"')

    const installed = await render({ installed: release })
    expect(installed).not.toMatch(/<button[^>]*role="radio"[^>]* disabled[ >]/)
    expect(installed).not.toContain('Download: ')
    expect(installed).toContain('aria-label="Remove Engine 4.0.3"')
  })

  it('says whether the chosen version checks messages', async () => {
    const chosen = await render({ installed: release }, { used: true })
    expect(chosen).toMatch(/role="radio"[^>]*aria-checked="true"|aria-checked="true"[^>]*role="radio"/)
    expect(chosen).toContain('Checks messages')
    expect(await render({ installed: release }, { used: true, enabled: false })).toContain('Chosen, but the engine is off')
  })

  it('shows why it refused the rules', async () => {
    const html = await render({ installed: release }, { problems: ['local.cf (line 1): nonsense'] })
    expect(html).toContain('Your rules have problems with 4.0.3')
    expect(html).toContain('local.cf (line 1): nonsense')
  })
})
