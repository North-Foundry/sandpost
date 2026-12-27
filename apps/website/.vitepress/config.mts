import { defineConfig, type HeadConfig } from 'vitepress'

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

export default defineConfig({
  lang: 'en',
  title: 'Sandpost',
  description: siteDescription,
  base: basePath,
  srcDir: 'src',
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
