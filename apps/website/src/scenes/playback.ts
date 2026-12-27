/**
 * The moment shown when nothing moves: the leading envelope is half turned to gold.
 */
export const STILL_TIME = 2.1

/**
 * What decides whether a scene may move.
 */
export interface PlaybackConditions {
  /**
   * The system asks for reduced motion.
   */
  reducedMotion: boolean
  /**
   * Some of the scene is on screen.
   */
  visible: boolean
  /**
   * The browser tab is in the background.
   */
  pageHidden: boolean
}

/**
 * Report whether a scene should advance. Reduced motion always wins.
 */
export function shouldAnimate({ reducedMotion, visible, pageHidden }: PlaybackConditions): boolean {
  return !reducedMotion && visible && !pageHidden
}

/**
 * The moment to draw: the scene's own, or a fixed one under reduced motion.
 */
export function sceneTime(elapsed: number, reducedMotion: boolean): number {
  return reducedMotion ? STILL_TIME : elapsed
}

/**
 * The moment of a feature's picture to draw, in seconds: it plays once and rests in its closing pose.
 * Under reduced motion it is always there.
 */
export function envelopeTime(elapsed: number, length: number, reducedMotion: boolean): number {
  return reducedMotion ? length : Math.min(length, Math.max(0, elapsed))
}
