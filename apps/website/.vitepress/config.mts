import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { documentationTheme, type ThemeConfig } from '@north-foundry/vitepress-theme/config'
import { sandpostTheme } from '@north-foundry/web-ui/themes'
import { defineConfig, loadEnv, type HeadConfig, type MarkdownRenderer } from 'vitepress'
import { liveLibrary } from '../../frontend/liveLibrary.ts'
import { links } from '../src/data/links.ts'
import { loadRelease } from '../src/data/loadRelease.ts'
import { menu } from '../src/data/menu.ts'
import { structuredData } from '../src/data/structuredData.ts'
import { pageFile, writeLlmsFiles } from '../src/llms/writeLlmsFiles.ts'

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

/**
 * Full public address of the home page.
 */
const homeUrl = `${siteUrl}${basePath}`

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
 * The release that the commands of the documentation name, the same that the home page offers.
 */
const { version } = await loadRelease()

/**
 * Replace `%VERSION%` with the published release before a page is parsed.
 */
function insertVersion(markdown: MarkdownRenderer): void {
  markdown.core.ruler.before('normalize', 'sandpost-version', (state) => {
    state.src = state.src.replaceAll('%VERSION%', version)
  })
}

/**
 * Render ` ```mermaid Caption ` fences as diagrams instead of code blocks. The definition is
 * URI-encoded so it passes through the Vue template compiler unchanged; the rest of the info string
 * becomes the diagram's caption and accessible name.
 */
function renderDiagrams(markdown: MarkdownRenderer): void {
  const renderFence = markdown.renderer.rules.fence
  markdown.renderer.rules.fence = (tokens, index, options, environment, renderer) => {
    const token = tokens[index]!
    const [language, ...captionWords] = token.info.trim().split(/\s+/)
    if (language !== 'mermaid') {
      return renderFence ? renderFence(tokens, index, options, environment, renderer) : ''
    }
    const caption = markdown.utils.escapeHtml(captionWords.join(' '))
    return `<MermaidDiagram code="${encodeURIComponent(token.content)}" caption="${caption}" />\n`
  }
}

/**
 * North Foundry's documentation theme, in the look of the application, which follows the system too.
 */
const documentation = documentationTheme({ theme: sandpostTheme })

export default defineConfig<ThemeConfig>({
  extends: documentation,
  lang: 'en',
  title: 'Sandpost',
  titleTemplate: ':title · Sandpost docs',
  description: siteDescription,
  base: basePath,
  srcDir: 'pages',
  outDir: 'dist',
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${basePath}favicon.svg` }],
    ['meta', { name: 'theme-color', content: '#1d4fa8' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'Sandpost' }],
    ['meta', { property: 'og:image', content: `${homeUrl}social-preview.png` }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
    ['meta', { property: 'og:image:alt', content: 'Sandpost: send emails, deliver none' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
  ],
  themeConfig: {
    menu,
    // On a phone the header has no room for its links, so they are in the menu.
    links: [
      { title: 'Docs', link: '/docs/', smallScreens: 'start' },
      { title: 'Features', link: '/#features', smallScreens: 'start' },
      { title: 'GitHub', link: links.repository, smallScreens: 'end' },
      { title: 'by North Foundry', link: links.northFoundry, smallScreens: 'end' },
    ],
  },
  markdown: {
    config(markdown) {
      insertVersion(markdown)
      renderDiagrams(markdown)
    },
  },
  sitemap: { hostname: homeUrl },
  vite: {
    // Mermaid is split into chunks that only pages with diagrams load.
    build: { chunkSizeWarningLimit: 1600 },
    plugins: [
      library ? liveLibrary({
        source: path.resolve(root, library, 'src'),
        mirror: path.join(root, '.library'),
        builds: true,
      }) : undefined,
    ],
  },
  /**
   * Give each page its theme before any script runs: the home page has the site's own accent.
   */
  async transformHtml(html, id, context) {
    const marked = await documentation.transformHtml?.(html, id, context) ?? html
    return context.pageData.frontmatter.layout === false
      ? marked.replace(/data-accent="[^"]*"/, 'data-accent="bold"')
      : marked
  },
  /**
   * Write what search engines and language models look for beside the pages.
   */
  async buildEnd(site) {
    await documentation.buildEnd?.(site)
    writeFileSync(path.join(site.outDir, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${homeUrl}sitemap.xml\n`)
    writeLlmsFiles({
      pagesDirectory: site.srcDir,
      outputDirectory: site.outDir,
      site: homeUrl,
      description: siteDescription,
      version,
      menu,
    })
  },
  /**
   * Add the canonical address, the social preview and the description for search engines of each page.
   */
  transformPageData(pageData) {
    const url = `${homeUrl}${publicPath(pageData.relativePath)}`
    const description = pageData.description || siteDescription
    const home = pageData.relativePath === 'index.md'
    const pageHead: HeadConfig[] = [
      ['link', { rel: 'canonical', href: url }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:title', content: pageData.title }],
      ['meta', { property: 'og:description', content: description }],
      ['script', { type: 'application/ld+json' }, structuredData({ site: homeUrl, url, title: pageData.title, description, home })],
    ]
    const markdown = pageData.relativePath
    if (menu.some((group) => group.pages.some((page) => pageFile(page.link) === markdown))) {
      pageHead.push(['link', { rel: 'alternate', type: 'text/markdown', href: `${homeUrl}${markdown}` }])
    }
    pageData.frontmatter.head = [...(pageData.frontmatter.head ?? []), ...pageHead]
  },
})
