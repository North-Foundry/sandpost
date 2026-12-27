import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chapterAt, chapters } from '../.vitepress/data/tour.ts'

/**
 * The marked chapter follows the recording, in both of its cuts.
 */
test('the chapter follows the time', () => {
  for (const cut of ['wide', 'narrow'] as const) {
    chapters.forEach(({ start, still }, index) => {
      assert.equal(chapterAt(start[cut], cut), index)
      assert.equal(chapterAt(still[cut], cut), index)
    })
    assert.equal(chapterAt(1000, cut), chapters.length - 1)
  }
})
