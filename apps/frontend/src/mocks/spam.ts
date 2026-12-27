import type { SpamCheck } from '@/api/contracts'

/**
 * Synthetic result of a SpamAssassin check, with rules that add to and subtract from the score.
 */
export const MOCK_SPAM_CHECK: SpamCheck = {
  engine: {
    id: 'spamassassin',
    name: 'SpamAssassin',
    version: '4.0.3',
    score: { kind: 'points', spamDirection: 'higher', decimals: 1 },
    customRules: false,
    defaultRules: true
  },
  report: {
    score: { value: 2.293, threshold: 5, minimum: null, maximum: null },
    engineVerdict: { isSpam: false, label: null },
    findings: [
      { name: 'ALL_TRUSTED', score: -1, description: 'Passed through trusted hosts only via SMTP' },
      { name: 'HTML_MESSAGE', score: 0.001, description: 'HTML included in message' },
      { name: 'MISSING_DATE', score: 2.739, description: 'Missing Date: header' },
      { name: 'MISSING_MID', score: 0.552, description: 'Missing Message-Id: header' },
      { name: 'TVD_RCVD_IP', score: 0.001, description: 'Message was received from an IP address' }
    ]
  }
}
