import { expect, test } from 'vitest'
import { splitMatches } from './highlight'

test('every occurrence is found, whatever its case, and the text stays whole', () => {
  const parts = splitMatches('Session started session=1', 'session')
  expect(parts).toEqual([
    { text: 'Session', found: true },
    { text: ' started ', found: false },
    { text: 'session', found: true },
    { text: '=1', found: false }
  ])
  expect(parts.map((part) => part.text).join('')).toBe('Session started session=1')
})

test('signs of a pattern are plain text, and no search marks nothing', () => {
  expect(splitMatches('map(error) [x].*', '(error) [').filter((part) => part.found)).toEqual([{ text: '(error) [', found: true }])
  expect(splitMatches('anything', '.')).toEqual([{ text: 'anything', found: false }])
  expect(splitMatches('anything', '  ')).toEqual([{ text: 'anything', found: false }])
})
