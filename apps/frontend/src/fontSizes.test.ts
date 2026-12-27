import { describe, expect, it } from 'vitest'

/** Every source of the interface, as text. The mocks hold emails, which are content. */
const sources = import.meta.glob<string>(
  ['../index.html', './**/*.{vue,ts,css}', '!./mocks/**', '!./**/*.test.ts'],
  { query: '?raw', import: 'default', eager: true }
)

/** Sizes written by hand, Tailwind's own, and the steps of the theme's scale that are for websites. */
const FOREIGN_SIZE = /(?<![\w-])text-(?:xs|sm|base|lg|\d?xl|lede|intro|headline|display)(?![\w-])|(?<![\w-])text-\[(?:length:)?[\d.]+[a-z%]+\]|font-size\s*:|fontSize\s*:/g

describe('font sizes', () => {
  it('come only from the five steps the theme has for an interface', () => {
    const found = Object.entries(sources).flatMap(([file, text]) => {
      return [...text.matchAll(FOREIGN_SIZE)].map(([size]) => `${file} ${size}`)
    })

    expect(Object.keys(sources).length).toBeGreaterThan(100)
    expect(found).toEqual([])
  })
})
