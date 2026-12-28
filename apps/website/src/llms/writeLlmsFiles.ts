import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { MenuGroup } from '@north-foundry/vitepress-theme/config'
import { plainMarkdown } from './plainMarkdown.ts'

/**
 * Where the pages come from, where the site goes and what it says about itself.
 */
export interface LlmsSite {
  pagesDirectory: string
  outputDirectory: string
  /**
   * Public address of the site, with a slash at its end.
   */
  site: string
  description: string
  version: string
  menu: MenuGroup[]
}

/**
 * The source file of a page in the menu, such as `docs/index.md` for `/docs/`.
 */
export function pageFile(link: string): string {
  return `${link.slice(1)}${link.endsWith('/') ? 'index' : ''}.md`
}

/**
 * Write the documentation for language models: `llms.txt` lists the pages, `llms-full.txt` holds all
 * of them, and each page has a Markdown version beside its HTML. The menu gives the order.
 */
export function writeLlmsFiles(options: LlmsSite): void {
  const { pagesDirectory, outputDirectory, site, description, version, menu } = options
  const introduction = `# Sandpost\n\n> ${description}\n\n`
    + 'Sandpost captures the email that applications under development send, and delivers none of it. '
    + `People and AI agents can then read and check the messages. This documentation describes release ${version}.\n`
  const index = [introduction]
  const full = [introduction]
  for (const group of menu) {
    const entries = group.pages.map(({ title, link }) => {
      const file = pageFile(link)
      const source = readFileSync(join(pagesDirectory, file), 'utf8')
      const summary = /^description: (.+)$/m.exec(source)?.[1]
      const text = plainMarkdown(source, { site, file, version })
      const output = join(outputDirectory, file)
      mkdirSync(dirname(output), { recursive: true })
      writeFileSync(output, text)
      full.push(`---\n\nSource: ${site}${link.slice(1)}\n\n${text}`)
      return `- [${title}](${site}${file})${summary ? `: ${summary}` : ''}`
    })
    index.push(`## ${group.title}\n\n${entries.join('\n')}\n`)
  }
  index.push(`## Optional\n\n- [The whole documentation in one file](${site}llms-full.txt)\n`)
  writeFileSync(join(outputDirectory, 'llms.txt'), index.join('\n'))
  writeFileSync(join(outputDirectory, 'llms-full.txt'), full.join('\n'))
}
