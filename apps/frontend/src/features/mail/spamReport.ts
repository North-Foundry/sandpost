import type { SpamEngine, SpamFinding, SpamReport, SpamScore } from '@/api/contracts'

/**
 * How far a message is from being spam for the engine that checked it.
 */
export type SpamLevel = 'clear' | 'near' | 'spam'

/**
 * Share of the threshold, before reaching it, in which a message counts as near.
 */
const NEAR_SHARE = 0.2

/**
 * Compare a report with the engine's own limits, or return null when it gives none.
 *
 * The engine's verdict wins over its numbers. `near` is the only level of ours: the last fifth
 * before the threshold.
 */
export function spamLevel(report: SpamReport, direction: SpamEngine['score']['spamDirection']): SpamLevel | null {
  const { score, engineVerdict } = report
  if (engineVerdict?.isSpam) return 'spam'
  if (!score || score.threshold === null) return engineVerdict ? 'clear' : null

  // Positive while the threshold has not been reached, whichever way the scale goes.
  const distance = direction === 'higher' ? score.threshold - score.value : score.value - score.threshold
  if (distance <= 0 && !engineVerdict) return 'spam'
  return distance <= Math.abs(score.threshold) * NEAR_SHARE ? 'near' : 'clear'
}

/**
 * Tell whether a finding moved the message towards spam or away from it; weights too small to
 * matter do neither.
 */
export function findingEffect(finding: SpamFinding, direction: SpamEngine['score']['spamDirection']): 'towards' | 'away' | null {
  if (finding.score === null || Math.abs(finding.score) < 0.1) return null
  return (finding.score > 0) === (direction === 'higher') ? 'towards' : 'away'
}

/**
 * Where a score and its threshold fall on the visible scale, as percentages of its width.
 */
export interface ScoreGauge {
  minimum: number,
  maximum: number,
  position: number,
  threshold: number | null
}

/**
 * Place a score on the engine's scale, or return null when the engine gives no way to draw one.
 *
 * Points without limits of their own go from zero to twice the threshold, which stays in the
 * middle. A score outside the scale stops at its edge.
 */
export function scoreGauge(score: SpamScore, kind: SpamEngine['score']['kind']): ScoreGauge | null {
  const minimum = score.minimum ?? 0
  const maximum = score.maximum ?? (kind === 'probability' ? 1 : score.threshold === null ? 0 : score.threshold * 2)
  if (!(maximum > minimum)) return null

  /**
   * Convert a value of the scale to a percentage of its width.
   */
  const place = (value: number) => Math.min(100, Math.max(0, ((value - minimum) / (maximum - minimum)) * 100))
  return {
    minimum,
    maximum,
    position: place(score.value),
    threshold: score.threshold === null ? null : place(score.threshold)
  }
}

/**
 * Format a value of the engine's scale, with more digits when rounding would make a score look
 * equal to the threshold it has not reached.
 */
export function formatScore(value: number, threshold: number | null, scale: SpamEngine['score'], locale: string): string {
  /**
   * Format with the supplied number of decimals.
   */
  const format = (number: number, decimals: number) => new Intl.NumberFormat(locale, {
    style: scale.kind === 'probability' ? 'percent' : 'decimal',
    maximumFractionDigits: decimals
  }).format(number)
  const text = format(value, scale.decimals)
  const misleading = threshold !== null && value !== threshold && text === format(threshold, scale.decimals)
  return misleading ? format(value, 3) : text
}

/**
 * Format what one finding added or removed, always with its sign and enough digits for small ones.
 */
export function formatFindingScore(score: number, locale: string): string {
  return new Intl.NumberFormat(locale, { signDisplay: 'exceptZero', minimumFractionDigits: 1, maximumFractionDigits: 3 }).format(score)
}

/**
 * Order findings by how much they weighed in either direction, those without a score last.
 */
export function findingsByWeight(findings: SpamFinding[]): SpamFinding[] {
  return [...findings].sort((left, right) => Math.abs(right.score ?? 0) - Math.abs(left.score ?? 0))
}
