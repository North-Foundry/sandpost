import type { MenuGroup } from '@north-foundry/vitepress-theme/config'

/**
 * The menu of the documentation, in reading order. A test checks that it lists every page once.
 */
export const menu: MenuGroup[] = [
  {
    title: 'Getting started',
    pages: [
      { title: 'Introduction', link: '/docs/' },
      { title: 'Quick start', link: '/docs/quick-start' },
      { title: 'Desktop app', link: '/docs/install/desktop' },
      { title: 'Docker', link: '/docs/install/docker' },
      { title: 'Command line', link: '/docs/install/binary' },
      { title: 'First-run setup', link: '/docs/first-run' },
      { title: 'Send your first email', link: '/docs/first-email' },
    ],
  },
  {
    title: 'Reading mail',
    pages: [
      { title: 'Inboxes, folders and search', link: '/docs/guides/views-and-search' },
      { title: 'Query language', link: '/docs/guides/query-language' },
      { title: 'IMAP accounts', link: '/docs/guides/imap-accounts' },
      { title: 'Settings and notifications', link: '/docs/guides/settings' },
    ],
  },
  {
    title: 'Testing mail',
    pages: [
      { title: 'HTML compatibility', link: '/docs/guides/html-compatibility' },
      { title: 'Link checks', link: '/docs/guides/link-checks' },
      { title: 'Spam checks', link: '/docs/guides/spam-checks' },
      { title: 'Personas', link: '/docs/guides/personas' },
      { title: 'MCP server', link: '/docs/guides/mcp' },
    ],
  },
  {
    title: 'Managing a team',
    pages: [
      { title: 'Users and roles', link: '/docs/guides/users-and-roles' },
      { title: 'Scopes', link: '/docs/guides/scopes' },
      { title: 'SMTP access', link: '/docs/guides/smtp-access' },
      { title: 'Relay and forwarding', link: '/docs/guides/relay-and-forwarding' },
    ],
  },
  {
    title: 'Configuration',
    pages: [
      { title: 'Overview', link: '/docs/configuration/' },
      { title: 'HTTP and web interface', link: '/docs/configuration/http' },
      { title: 'SMTP listener', link: '/docs/configuration/smtp' },
      { title: 'IMAP listener', link: '/docs/configuration/imap' },
      { title: 'Storage', link: '/docs/configuration/storage' },
      { title: 'All settings', link: '/docs/configuration/reference' },
    ],
  },
  {
    title: 'Operations',
    pages: [
      { title: 'Deployment', link: '/docs/operations/deployment' },
      { title: 'Security', link: '/docs/operations/security' },
      { title: 'Commands and maintenance', link: '/docs/operations/cli' },
      { title: 'Troubleshooting', link: '/docs/operations/troubleshooting' },
    ],
  },
  {
    title: 'Reference',
    pages: [
      { title: 'HTTP API', link: '/docs/reference/http-api' },
      { title: 'Limits and status', link: '/docs/reference/limits' },
    ],
  },
]
