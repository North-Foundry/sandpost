/**
 * How far from its place a part of the header starts, in pixels, when a page takes it over from another
 * one. `from` and `to` are its distances from the window's left edge on the two pages. Zero means it does not move,
 * as under reduced motion.
 */
export function slideOffset(from: number | undefined, to: number, reducedMotion: boolean): number {
  if (from === undefined || reducedMotion || Math.abs(from - to) < 1) return 0
  return from - to
}
