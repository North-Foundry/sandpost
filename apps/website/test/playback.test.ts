import assert from 'node:assert/strict'
import { test } from 'node:test'
import { envelopeTime, sceneTime, shouldAnimate, STILL_TIME } from '../.vitepress/theme/landing/scenes/playback.ts'

const moving = { reducedMotion: false, visible: true, pageHidden: false }

/**
 * Nothing moves when the system asks for reduced motion, whatever else is true.
 */
test('reduced motion stops every scene', () => {
  assert.equal(shouldAnimate(moving), true)
  assert.equal(shouldAnimate({ ...moving, reducedMotion: true }), false)
})

/**
 * Scrolling away and switching tabs each stop the drawing.
 */
test('unseen scenes stand still', () => {
  assert.equal(shouldAnimate({ ...moving, visible: false }), false)
  assert.equal(shouldAnimate({ ...moving, pageHidden: true }), false)
})

/**
 * Under reduced motion every scene shows the same moment, however long it has been on screen.
 */
test('reduced motion shows the still moment', () => {
  assert.equal(sceneTime(0, true), STILL_TIME)
  assert.equal(sceneTime(7, true), STILL_TIME)
  assert.equal(sceneTime(7, false), 7)
})

/**
 * A feature's picture plays once and rests; under reduced motion it is at rest from the start.
 */
test('pictures end in their closing pose', () => {
  assert.equal(envelopeTime(-0.2, 2, false), 0)
  assert.equal(envelopeTime(1.2, 2, false), 1.2)
  assert.equal(envelopeTime(9, 2, false), 2)
  assert.equal(envelopeTime(0, 2, true), 2)
})
