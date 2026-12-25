/**
 * The Sandpost mark as a grid of pixels, the same as the app icon (`assets/brand/Sandpost.icon`) and
 * the mark beside the name in the app. Each digit is a position in `ENVELOPE_COLORS`; a dot is empty.
 */
export const ENVELOPE_ROWS = [
  '.0000000000000000000....',
  '141010101010101010143...',
  '244411111111111114443...',
  '114441111111111144433...',
  '212144111111111443332...',
  '121114411111114433333...',
  '212121444111444333237...',
  '111211144414443333333...',
  '212121212444233373787...',
  '121212121222333337888...',
  '21212122223222787878....',
  '1212122222222777888.8...',
  '222232223277777878....5.',
  '.2222222277777788...7...',
  '.............7..7.6..6.5',
  '..............6..5.6..7.',
] as const

/**
 * The colours of the mark: five blues for the paper, then four sands.
 */
export const ENVELOPE_COLORS = [
  0xc9e4ff,
  0x8cc8ff,
  0x5b8fd6,
  0x2f6bc4,
  0x1b4a92,
  0xf3d9ae,
  0xe8bf82,
  0xd9a35c,
  0xbd8440,
] as const
