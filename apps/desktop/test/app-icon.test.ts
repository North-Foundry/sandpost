import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'
import { ENVELOPE_COLORS, ENVELOPE_ROWS, ENVELOPE_SANDS } from '../../frontend/src/features/splash/envelope'
import { appIconFiles, drawEnvelope, SANDS } from '../icon/artwork'
import { animatedLogoSvg, faviconSvg, logoSvg } from '../icon/logo'

const repository = path.resolve(import.meta.dirname, '../../..')

/**
 * The committed artwork is what the script draws, so neither changes without the other.
 */
test.each([
  ...Object.entries(appIconFiles()).map(([name, content]) => [`assets/brand/Sandpost.icon/${name}`, content] as const),
  ['assets/brand/sandpost-logo.svg', logoSvg()] as const,
  ['assets/brand/sandpost-favicon.svg', faviconSvg()] as const,
  ['apps/frontend/src/assets/sandpost-favicon.svg', faviconSvg()] as const,
  ['apps/frontend/src/assets/sandpost-mark.svg', animatedLogoSvg()] as const,
])('the script draws the committed %s', async (name, content) => {
  expect(content).toBe(await readFile(path.join(repository, name), 'utf8'))
})

test('the opening animation starts from the envelope of the icon', () => {
  const splash = ENVELOPE_ROWS.flatMap((line, row) => [...line].flatMap((tone, column) => (
    tone === '.' ? [] : [`${column},${row} ${ENVELOPE_COLORS[Number(tone)]}`]
  )))
  const icon = [...drawEnvelope().values()].map(({ column, row, color }) => `${column},${row} ${color}`)
  expect(splash).toEqual(icon)
  expect(ENVELOPE_SANDS).toEqual(SANDS)
})

test('the animated logo stands still with reduced motion', () => {
  const [, reduced] = /prefers-reduced-motion: reduce\) \{([^@]*)/.exec(animatedLogoSvg())!
  expect(reduced).toContain('.crumb { animation: none }')
  expect(reduced).toContain('.grain { display: none }')
})
