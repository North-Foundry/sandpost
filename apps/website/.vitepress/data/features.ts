import type { EnvelopeSceneName } from '../theme/landing/envelopes/envelopeScenes.ts'

/**
 * One capability of Sandpost, with the picture that acts it out.
 */
export interface Feature {
  title: string
  description: string
  scene: EnvelopeSceneName
}

/**
 * A shelf of the cabinet: four features that belong together.
 */
export interface FeatureShelf {
  title: string
  features: readonly Feature[]
}

/**
 * The shelves from top to bottom.
 */
export const featureShelves: readonly FeatureShelf[] = [
  {
    title: 'Catch',
    features: [
      { title: 'SMTP capture', description: 'Test emails stay in Sandpost by default.', scene: 'capture' },
      { title: 'Team access', description: 'Roles and scopes decide who sees each message.', scene: 'team' },
      { title: 'Search and smart folders', description: 'Save the searches you repeat and share them with your team.', scene: 'search' },
      { title: 'Public links', description: 'Show one email to someone without an account.', scene: 'share' },
    ],
  },
  {
    title: 'Check',
    features: [
      { title: 'HTML compatibility', description: 'See which HTML and CSS each email client supports.', scene: 'compatibility' },
      { title: 'Link checks', description: 'Find broken links before your users do.', scene: 'links' },
      { title: 'Spam checks', description: 'See the spam score of an email and what raised it.', scene: 'spam' },
      { title: 'Personas', description: 'Virtual recipients that open emails and click links on their own.', scene: 'personas' },
    ],
  },
  {
    title: 'Connect',
    features: [
      { title: 'IMAP access', description: 'Read captured mail in the email client you already use.', scene: 'imap' },
      { title: 'HTTP API', description: 'Fetch messages from your automated tests.', scene: 'api' },
      { title: 'MCP server', description: 'Let your AI agent find and read the emails it triggers.', scene: 'agents' },
      { title: 'Relay and forwarding', description: 'Let real delivery through, only for the scopes you choose.', scene: 'relay' },
    ],
  },
]
