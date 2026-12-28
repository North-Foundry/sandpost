import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { menu } from '../src/data/menu.ts'
import { plainMarkdown } from '../src/llms/plainMarkdown.ts'
import { pageFile, writeLlmsFiles } from '../src/llms/writeLlmsFiles.ts'

const page = { site: 'https://example.test/', file: 'docs/guides/page.md', version: '1.2.3' }
const pagesDirectory = resolve(fileURLToPath(import.meta.url), '..', '..', 'pages')

test('components, tabs and notes become plain Markdown', () => {
  const source = [
    '---', 'title: Page', '---', '', '## Stop {#stop}', '', 'Press <Kbd>Ctrl+C</Kbd>.', '',
    '::: warning Take care', 'Read this.', ':::', '',
    '::: code-group', '', '```bash [macOS]', 'run %VERSION% <Kbd>', '```', '', ':::', '',
    '<ReferenceEntry type="Text">', '<template #title>', '', '### `subject`', '', '</template>', '', '</ReferenceEntry>',
  ].join('\n')
  assert.equal(plainMarkdown(source, page), [
    '## Stop', '', 'Press Ctrl+C.', '', '**Warning: Take care**', 'Read this.', '',
    'macOS:', '', '```bash', 'run 1.2.3 <Kbd>', '```', '', '### `subject`', '', 'Type: Text', '',
  ].join('\n'))
})

test('links between pages become full addresses', () => {
  const links = '[a](./other.md#part) [b](../index.md) [c](#here) [d](/#download) [e](https://e.test/x)'
  assert.equal(plainMarkdown(links, page), '[a](https://example.test/docs/guides/other.md#part) '
    + '[b](https://example.test/docs/index.md) [c](https://example.test/docs/guides/page.md#here) '
    + '[d](https://example.test/#download) [e](https://e.test/x)\n')
})

test('every page is listed and has a Markdown version without components', () => {
  const outputDirectory = mkdtempSync(join(tmpdir(), 'sandpost-llms-'))
  try {
    writeLlmsFiles({ pagesDirectory, outputDirectory, site: page.site, description: 'About.', version: '1.2.3', menu })
    const index = readFileSync(join(outputDirectory, 'llms.txt'), 'utf8')
    const full = readFileSync(join(outputDirectory, 'llms-full.txt'), 'utf8')
    for (const { link } of menu.flatMap((group) => group.pages)) {
      const text = readFileSync(join(outputDirectory, pageFile(link)), 'utf8')
      assert.ok(index.includes(`(${page.site}${pageFile(link)}): `), link)
      assert.ok(full.includes(text), link)
      assert.doesNotMatch(text, /^:::|<\/?(?:Kbd|ReferenceEntry|template)\b|%VERSION%/m, link)
    }
  } finally {
    rmSync(outputDirectory, { recursive: true })
  }
})
