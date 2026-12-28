import assert from 'node:assert/strict'
import { test } from 'node:test'
import { slideOffset } from '../src/header/slideOffset.ts'

/**
 * The logo starts where the other page had it, whichever way it goes.
 */
test('the logo slides from its previous place', () => {
  assert.equal(slideOffset(185, 16, false), 169)
  assert.equal(slideOffset(16, 185, false), -169)
})

/**
 * Reduced motion shows the logo in its place at once.
 */
test('reduced motion keeps the logo still', () => {
  assert.equal(slideOffset(185, 16, true), 0)
})

/**
 * Nothing moves on the first page or between pages that have the logo in the same place.
 */
test('a logo that has not moved stands still', () => {
  assert.equal(slideOffset(undefined, 16, false), 0)
  assert.equal(slideOffset(16, 16, false), 0)
})
