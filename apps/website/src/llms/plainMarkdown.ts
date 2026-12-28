/**
 * What a page needs to stand on its own, away from the site.
 */
export interface PageAddress {
  /**
   * Public address of the site, with a slash at its end.
   */
  site: string
  /**
   * File of the page inside `pages`, such as `docs/quick-start.md`.
   */
  file: string
  /**
   * The release that `%VERSION%` stands for.
   */
  version: string
}

/**
 * Turn a relative link between pages into the full address of the Markdown version.
 */
function absoluteLink(target: string, page: PageAddress): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return target
  if (target.startsWith('#')) return `${page.site}${page.file}${target}`
  return new URL(target.replace(/^\//, page.site), `${page.site}${page.file}`).href
}

/**
 * Rewrite one line of text: components become plain words and links become full addresses.
 */
function plainLine(line: string, page: PageAddress): string {
  return line
    .replace(/<\/?Kbd>/g, '')
    .replace(/<br\s*\/?>/g, ' ')
    .replace(/^(#{1,6} .*?)\s*\{#[\w-]+\}$/, '$1')
    .replace(/\]\(([^)\s]+)\)/g, (_, target: string) => `](${absoluteLink(target, page)})`)
}

/**
 * Turn the source of a page into Markdown that reads well without the site: no metadata, no
 * components, and the title of each tab and note as text.
 */
export function plainMarkdown(source: string, page: PageAddress): string {
  const lines = source.replaceAll('%VERSION%', page.version).replace(/^---\n.*?\n---\n/s, '').split('\n')
  const result: string[] = []
  let fence: string | undefined
  let entryType: string | undefined
  for (const line of lines) {
    const [, indent = '', marks, info = ''] = /^(\s*)(`{3,})(.*)$/.exec(line) ?? []
    if (marks) {
      if (fence) {
        fence = undefined
        result.push(line)
        continue
      }
      fence = marks
      const tab = /\[(.+)\]/.exec(info)?.[1]
      if (tab) result.push(`${indent}${tab}:`, '')
      result.push(`${indent}${marks}${info.trim().split(/\s+/)[0]}`)
      continue
    }
    if (fence) {
      result.push(line)
      continue
    }
    const note = /^\s*:::+\s*([\w-]*)\s*(.*)$/.exec(line)
    if (note) {
      const [, kind = '', title = ''] = note
      if (kind && kind !== 'code-group') {
        const label = kind[0]!.toUpperCase() + kind.slice(1)
        result.push(plainLine(`**${title ? `${label}: ${title}` : label}**`, page))
      }
      continue
    }
    const entry = /^<ReferenceEntry type="([^"]*)">$/.exec(line.trim())
    if (entry) {
      entryType = entry[1]
      continue
    }
    if (line.trim() === '</template>' && entryType) {
      result.push(`Type: ${entryType}`)
      entryType = undefined
      continue
    }
    if (/^<\/?(?:ReferenceEntry|template|p)\b[^>]*>$/.test(line.trim())) continue
    result.push(plainLine(line, page))
  }
  return `${result.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`
}
