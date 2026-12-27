import assert from 'node:assert/strict'
import { test } from 'node:test'
import { examples } from '../src/data/examples.ts'

/**
 * A server that others can reach refuses mail without a name and a password, so an example without them
 * would not work.
 */
test('every example has the server, its port, a name and a password', () => {
  assert.equal(new Set(examples.map(({ id }) => id)).size, examples.length)
  for (const { label, code } of examples) {
    for (const part of ['my-sandpost.example.com', '1025', 'my-app', 'my-password']) {
      assert.ok(code.includes(part), `${label} lacks ${part}`)
    }
  }
})
