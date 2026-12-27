import assert from 'node:assert/strict'
import { test } from 'node:test'
import { featureShelves } from '../.vitepress/data/features.ts'
import { drawEnvelopeScene, envelopeScenes, SCENE_HEIGHT, SCENE_WIDTH, type EnvelopeSceneName, type Surface } from '../.vitepress/theme/landing/envelopes/envelopeScenes.ts'

const features = featureShelves.flatMap((shelf) => shelf.features)

/**
 * Draw a picture without a browser and return the colour of each square.
 */
function render(name: EnvelopeSceneName, time: number): string[] {
  const squares = Array<string>(SCENE_WIDTH * SCENE_HEIGHT).fill('')
  const surface: Surface = {
    fillStyle: '',
    /**
     * Empty the picture.
     */
    clearRect() {
      squares.fill('')
    },
    /**
     * Colour the squares of a rectangle that are inside the picture.
     */
    fillRect(left, top, width, height) {
      for (let row = Math.max(0, top); row < Math.min(SCENE_HEIGHT, top + height); row++) {
        for (let column = Math.max(0, left); column < Math.min(SCENE_WIDTH, left + width); column++) {
          squares[row * SCENE_WIDTH + column] = String(this.fillStyle)
        }
      }
    },
  }
  drawEnvelopeScene(surface, name, time)
  return squares
}

/**
 * The cabinet has three shelves of four compartments, and no picture is missing or used twice.
 */
test('every compartment has a picture of its own', () => {
  assert.deepEqual(featureShelves.map((shelf) => shelf.features.length), [4, 4, 4])
  assert.deepEqual(features.map((feature) => feature.scene).sort(), Object.keys(envelopeScenes).sort())
})

/**
 * A picture fills its compartment, moves, and its closing pose differs from where it began.
 */
test('every picture acts and fills its compartment', () => {
  for (const { scene } of features) {
    const first = render(scene, 0)
    const last = render(scene, envelopeScenes[scene].length)
    assert.ok(!first.includes('') && !last.includes(''), `${scene} has holes`)
    assert.notDeepEqual(first, last, `${scene} does not move`)
  }
})
