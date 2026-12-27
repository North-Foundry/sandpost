/**
 * Verify every internal link and fragment in the built site.
 *
 * VitePress already rejects dead Markdown links during the build, but links rendered by Vue
 * components, raw HTML and the theme are only visible in the generated pages. This script reads
 * `dist`, resolves each internal `href` the way a static host with clean URLs would, and checks
 * that the target page exists and contains the referenced fragment identifier.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const siteDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputDirectory = join(siteDirectory, 'dist')
const basePath = normalizeBasePath(process.env.WEBSITE_BASE)

/**
 * Normalize an optional base path to the leading and trailing slash form used by the build.
 */
function normalizeBasePath(value: string | undefined): string {
  const trimmed = value?.trim().replace(/^\/+|\/+$/g, '')
  return trimmed ? `/${trimmed}/` : '/'
}

/**
 * Return every HTML file below a directory, depth first.
 */
function htmlFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) {
      return htmlFiles(path)
    }
    return path.endsWith('.html') ? [path] : []
  })
}

/**
 * Return the public URL path of a built page, such as `/about` for
 * `dist/about.html` and `/` for `dist/index.html`.
 */
function pagePath(file: string): string {
  const relativePath = relative(outputDirectory, file).split('\\').join('/')
  return `/${relativePath.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '')}`
}

/**
 * Map a site-relative URL path to the file a clean-URL static host would serve, if any.
 */
function fileForPath(urlPath: string): string | undefined {
  const decodedPath = decodeURIComponent(urlPath)
  const candidates = decodedPath.endsWith('/')
    ? [join(outputDirectory, decodedPath, 'index.html')]
    : [
        join(outputDirectory, decodedPath),
        join(outputDirectory, `${decodedPath}.html`),
        join(outputDirectory, decodedPath, 'index.html'),
      ]
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile())
}

/**
 * Collect the `id` attributes of a page, which are the valid fragment targets.
 */
function fragmentIdentifiers(html: string): Set<string> {
  return new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => decodeHtmlEntities(match[1])))
}

/**
 * Decode the few HTML entities that appear in generated attribute values.
 */
function decodeHtmlEntities(value: string): string {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
}

/**
 * Return the internal link targets of a page, ignoring external, mail and script URLs.
 */
function internalLinks(html: string): string[] {
  return [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)]
    .map((match) => decodeHtmlEntities(match[1]))
    .filter((target) => target !== '' && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target))
}

/**
 * Check all pages and return human-readable problems.
 */
function findProblems(): string[] {
  if (!existsSync(outputDirectory)) {
    return [`Build output not found at ${outputDirectory}; run the build first.`]
  }
  const pages = htmlFiles(outputDirectory)
  const identifierCache = new Map<string, Set<string>>()
  const problems: string[] = []
  let checkedLinks = 0

  /**
   * Return the fragment identifiers of a built file, reading each file once.
   */
  const identifiersOf = (file: string): Set<string> => {
    let identifiers = identifierCache.get(file)
    if (!identifiers) {
      identifiers = fragmentIdentifiers(readFileSync(file, 'utf8'))
      identifierCache.set(file, identifiers)
    }
    return identifiers
  }

  for (const page of pages) {
    const html = readFileSync(page, 'utf8')
    const sourcePath = pagePath(page)
    for (const target of internalLinks(html)) {
      checkedLinks += 1
      const url = new URL(target, `https://site.invalid${basePath}${sourcePath.slice(1)}`)
      if (!url.pathname.startsWith(basePath)) {
        problems.push(`${sourcePath}: ${target} leaves the configured base path ${basePath}`)
        continue
      }
      const sitePath = `/${url.pathname.slice(basePath.length)}`
      const targetFile = fileForPath(sitePath)
      if (!targetFile) {
        problems.push(`${sourcePath}: ${target} does not resolve to a built file`)
        continue
      }
      const fragment = decodeURIComponent(url.hash.slice(1))
      if (fragment && targetFile.endsWith('.html') && !identifiersOf(targetFile).has(fragment)) {
        problems.push(`${sourcePath}: ${target} points to a missing fragment #${fragment}`)
      }
    }
  }
  console.log(`Checked ${checkedLinks} internal links across ${pages.length} pages.`)
  return problems
}

const problems = findProblems()
if (problems.length > 0) {
  console.error(problems.join('\n'))
  console.error(`${problems.length} broken internal link(s).`)
  process.exitCode = 1
} else {
  console.log('All internal links and fragments resolve.')
}
