import { expect, test } from 'vitest'
import { logEntryText } from './logs'

test('a copied entry reads as in the file, with its details indented', () => {
  const entry = { position: 1, source: 'runtime' as const, time: '2026-12-27T14:05:08.412+01:00', level: 'error' as const, target: 'sandpost', message: 'failed', details: '' }
  expect(logEntryText(entry)).toBe('2026-12-27T14:05:08.412+01:00 ERROR [sandpost] failed')
  expect(logEntryText({ ...entry, details: 'caused by: x\nstack:' })).toBe('2026-12-27T14:05:08.412+01:00 ERROR [sandpost] failed\n    caused by: x\n    stack:')
})
