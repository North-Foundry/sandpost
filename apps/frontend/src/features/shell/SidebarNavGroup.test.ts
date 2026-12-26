import { createSSRApp, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { renderToString } from 'vue/server-renderer'
import { ServerIcon } from '@lucide/vue'
import { SidebarMenu, SidebarProvider } from '@north-foundry/web-ui/sidebar'
import { describe, expect, it } from 'vitest'
import SidebarNavGroup from './SidebarNavGroup.vue'

/**
 * Render a group of two pages with one of them on screen, or neither, in an open sidebar or on the icon rail.
 */
async function render(current?: 'in' | 'out', open = true): Promise<string> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:page*', component: { render: () => null } }]
  })
  const items = [
    { name: 'in', to: '/in', icon: ServerIcon, label: 'Inbound', active: current === 'in', badge: '!' },
    { name: 'out', to: '/out', icon: ServerIcon, label: 'Outbound', active: current === 'out' }
  ]
  const app = createSSRApp({
    render: () => h(SidebarProvider, { defaultOpen: open }, () => h(SidebarMenu, () =>
      h(SidebarNavGroup, { icon: ServerIcon, label: 'SMTP', items, badgeLabel: 'not running' })))
  })
  app.use(router)
  return (await renderToString(app)).replace(/<!--.*?-->/g, '')
}

describe('a group of sidebar pages', () => {
  it('starts closed away from its pages, and still announces their problems', async () => {
    const html = await render()
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('href="/in"')
    expect(html).toContain('not running')
  })

  it('starts open on one of its pages and marks only that one', async () => {
    const html = await render('out')
    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain('href="/in"')
    expect(html.match(/aria-current="page"/g)).toHaveLength(1)
    expect(html.match(/data-active="true"/g)).toHaveLength(1)
  })

  it('becomes a menu on the icon rail, which has no room for nested rows', async () => {
    const html = await render('out', false)
    expect(html).toContain('aria-haspopup="menu"')
    expect(html).not.toContain('sidebar-menu-sub')
    expect(html).toContain('data-active="true"')
  })
})
