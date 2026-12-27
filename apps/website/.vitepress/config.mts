import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type HeadConfig } from 'vitepress'
import { liveLibrary } from '../../frontend/liveLibrary.ts'

const root = fileURLToPath(new URL('..', import.meta.url))

/**
 * The folder of a `web-ui` checkout to take the library from instead of the installed package, set in
 * `.env.local`.
 */
const library = loadEnv('', root, 'SANDPOST_').SANDPOST_UI_LIBRARY

/**
 * Public origin of the deployed site, for canonical links, social previews and the sitemap.
 */
const siteUrl = (process.env.WEBSITE_URL?.trim() || 'https://sandpost.northfoundry.eu').replace(/\/+$/, '')

/**
 * Path prefix for deployments below a domain root, such as `/sandpost/`.
 */
const basePath = normalizeBasePath(process.env.WEBSITE_BASE)

const siteDescription = 'An open-source SMTP server for testing and inspecting email in development.'

/**
 * Normalize an optional base path to the leading and trailing slash form VitePress expects.
 */
function normalizeBasePath(value: string | undefined): string {
  const trimmed = value?.trim().replace(/^\/+|\/+$/g, '')
  return trimmed ? `/${trimmed}/` : '/'
}

/**
 * Convert a page path such as `index.md` into its clean public URL path.
 */
function publicPath(relativePath: string): string {
  return relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')
}

/**
 * Give the page its theme before any script runs.
 */
function markTheme(html: string): string {
  return html.replace('<html', '<html data-theme="sandpost" data-accent="bold" class="paper"')
}

export default defineConfig({
  lang: 'en',
  title: 'Sandpost',
  description: siteDescription,
  base: basePath,
  srcDir: 'pages',
  outDir: 'dist',
  appearance: false,
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${basePath}favicon.svg` }],
    ['meta', { name: 'theme-color', content: '#1d4fa8' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'Sandpost' }],
    ['meta', { property: 'og:image', content: `${siteUrl}${basePath}social-preview.png` }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
  ],
  sitemap: { hostname: `${siteUrl}${basePath}` },
  vite: {
    plugins: [
      library ? liveLibrary({
        source: path.resolve(root, library, 'src'),
        mirror: path.join(root, '.library'),
        builds: true,
      }) : undefined,
      tailwindcss(),
      // The development server does not run `transformHtml`.
      { name: 'sandpost:theme', apply: 'serve', transformIndexHtml: markTheme },
    ],
    ssr: { noExternal: [/^@north-foundry\//, 'reka-ui', 'vue-sonner'] },
  },
  transformHtml: markTheme,
  /**
   * Add the canonical address and the social preview of each page.
   */
  transformPageData(pageData) {
    const url = `${siteUrl}${basePath}${publicPath(pageData.relativePath)}`
    const pageHead: HeadConfig[] = [
      ['link', { rel: 'canonical', href: url }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:title', content: pageData.title }],
      ['meta', { property: 'og:description', content: pageData.description || siteDescription }],
    ]
    pageData.frontmatter.head = [...(pageData.frontmatter.head ?? []), ...pageHead]
  },
})
