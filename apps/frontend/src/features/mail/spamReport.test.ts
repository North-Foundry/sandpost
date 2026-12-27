import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import type { SpamEngine, SpamReport as Report } from '@/api/contracts'
import { i18n } from '@/i18n'
import { findingEffect, findingsByWeight, formatFindingScore, formatScore, scoreGauge, spamLevel } from './spamReport'
import SpamReport from './SpamReport.vue'

const points: SpamEngine['score'] = { kind: 'points', spamDirection: 'higher', decimals: 1 }
const limits = { minimum: null, maximum: null }

/**
 * Render a report of an engine with the supplied scale.
 */
function render(score: SpamEngine['score'], report: Report): Promise<string> {
  const engine = { id: 'engine', name: 'Engine', version: '1', score, customRules: false }
  return renderToString(createSSRApp(SpamReport, { engine, report }).use(i18n))
}

describe('spam report', () => {
  it('keeps the threshold in the middle and stops at the edges of the scale', () => {
    expect(scoreGauge({ value: 2.5, threshold: 5, ...limits }, 'points')).toEqual({ minimum: 0, maximum: 10, position: 25, threshold: 50 })
    expect(scoreGauge({ value: 1000, threshold: 5, ...limits }, 'points')?.position).toBe(100)
    expect(scoreGauge({ value: -0.9, threshold: 5, ...limits }, 'points')?.position).toBe(0)
  })

  it('uses the scale the engine declares and draws nothing without one', () => {
    expect(scoreGauge({ value: 4, threshold: 3, minimum: 1, maximum: 10 }, 'points')).toMatchObject({ minimum: 1, maximum: 10 })
    expect(scoreGauge({ value: 0.25, threshold: null, ...limits }, 'probability')).toMatchObject({ maximum: 1, position: 25, threshold: null })
    expect(scoreGauge({ value: 4, threshold: null, ...limits }, 'points')).toBeNull()
  })

  it('never rounds a score to a threshold it has not reached', () => {
    expect(formatScore(2.293, 5, points, 'en')).toBe('2.3')
    expect(formatScore(4.96, 5, points, 'en')).toBe('4.96')
    expect(formatScore(5, 5, points, 'en')).toBe('5')
    expect(formatScore(0.42, null, { ...points, kind: 'probability' }, 'en')).toBe('42%')
    expect(formatFindingScore(0.001, 'en')).toBe('+0.001')
    expect(formatFindingScore(-1, 'en')).toBe('-1.0')
  })

  it('orders findings by weight in either direction', () => {
    const findings = [0.1, -1, null, 2.7].map((score) => ({ name: String(score), score, description: null }))
    expect(findingsByWeight(findings).map(({ score }) => score)).toEqual([2.7, -1, 0.1, null])
  })

  it('grades a message by the limits of its engine, whichever way the scale goes', () => {
    /**
     * Grade a score against a threshold, without a verdict of the engine.
     */
    const grade = (value: number, threshold: number | null, direction: 'higher' | 'lower' = 'higher') =>
      spamLevel({ score: { value, threshold, ...limits }, engineVerdict: null, findings: [] }, direction)
    expect([-1, 2.3, 4, 5, 102].map((value) => grade(value, 5))).toEqual(['clear', 'clear', 'near', 'spam', 'spam'])
    expect([9, 5.5, 5, 1].map((value) => grade(value, 5, 'lower'))).toEqual(['clear', 'near', 'spam', 'spam'])
    expect(grade(4, null)).toBeNull()
  })

  it('leaves the last word to the verdict of the engine', () => {
    const score = { value: 6, threshold: 5, ...limits }
    expect(spamLevel({ score, engineVerdict: { isSpam: false, label: null }, findings: [] }, 'higher')).toBe('near')
    expect(spamLevel({ score: null, engineVerdict: { isSpam: true, label: null }, findings: [] }, 'higher')).toBe('spam')
    expect(spamLevel({ score: null, engineVerdict: { isSpam: false, label: null }, findings: [] }, 'higher')).toBe('clear')
  })

  it('tells which findings moved a message towards spam', () => {
    const effects = [2.7, -1, 0.001, null].map((score) => findingEffect({ name: 'RULE', score, description: null }, 'higher'))
    expect(effects).toEqual(['towards', 'away', null, null])
    expect(findingEffect({ name: 'RULE', score: 2.7, description: null }, 'lower')).toBe('away')
  })

  it('explains the direction of the scale and reports a verdict without a score', async () => {
    const report: Report = { score: { value: 9, threshold: 3, ...limits }, engineVerdict: null, findings: [] }
    expect(await render(points, report)).toContain('The higher the score')
    expect(await render({ ...points, spamDirection: 'lower' }, report)).toContain('The lower the score')
    const verdict = await render({ ...points, kind: 'none' }, { score: null, engineVerdict: { isSpam: true, label: null }, findings: [] })
    expect(verdict).toContain('Engine considers this message spam')
    expect(verdict).not.toMatch(/The (higher|lower) the score/)
  })
})
