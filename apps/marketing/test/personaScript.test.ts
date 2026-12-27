import assert from 'node:assert/strict'
import { test } from 'node:test'
import { highlightLine } from '../src/personaScript.ts'

/**
 * Remove the markup added by the highlighter.
 */
function withoutTags(html: string): string {
  return html.replace(/<[^>]+>/g, '')
}

test('keeps the text of a line and escapes it', () => {
  assert.equal(withoutTags(highlightLine('  click link(text: "<b> & co");')), '  click link(text: "&lt;b&gt; &amp; co");')
})

test('does not color instructions inside comments and quoted text', () => {
  assert.equal(highlightLine('// wait, then open').match(/<span/g)?.length, 1)
  assert.equal(highlightLine('"click if open"').match(/<span/g)?.length, 1)
})
