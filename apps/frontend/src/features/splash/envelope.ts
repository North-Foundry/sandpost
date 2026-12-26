/**
 * The Sandpost mark as a grid of pixels, the same as the app icon (`assets/brand/Sandpost.icon`) and
 * the mark beside the name in the app, without the sand that falls from it: `crumble.ts` moves that.
 * Each digit is a position in `ENVELOPE_COLORS`; a dot is empty.
 */
export const ENVELOPE_ROWS = [
  '.0000000000000000000.',
  '141010101010101010143',
  '244411111111111114443',
  '114441111111111144433',
  '212144111111111443332',
  '121114411111114433333',
  '212121444111444333237',
  '111211144414443333333',
  '212121212444233373787',
  '121212121222333337888',
  '21212122223222787878.',
  '1212122222222777888.8',
  '222232223277777878...',
  '.2222222277777788....'
] as const

/**
 * The sands of the mark.
 */
export const ENVELOPE_SANDS = ['#fadb8a', '#f2bf54', '#e0a336', '#b57d21'] as const

/**
 * The colours of the mark: five blues for the paper, then the sands.
 */
export const ENVELOPE_COLORS = ['#c9e4ff', '#8cc8ff', '#5b8fd6', '#2f6bc4', '#1b4a92', ...ENVELOPE_SANDS] as const
