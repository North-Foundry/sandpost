import { TIMELINE } from './dust'
import { createDustRenderer } from './dustRenderer'

/**
 * What the page sends: the canvas to draw on, then possibly the wish to skip to the end.
 */
export type SplashRequest = { canvas: OffscreenCanvas } | 'skip'

/**
 * What the page hears back: the gold is about to uncover the app, or the animation is over.
 */
export type SplashReply = 'uncovering' | 'finished'

/**
 * The longest step between two frames, in milliseconds: after a stall the dust goes on from where it
 * was instead of jumping ahead.
 */
const LONGEST_STEP = 34

/**
 * How fast the animation plays, compared with the times it is written in.
 */
const SPEED = 1.2

let time = 0

/**
 * Tell the page how far the animation is.
 */
function reply(message: SplashReply): void {
  self.postMessage(message)
}

/**
 * Play the animation from its first frame to the last.
 */
function play(canvas: OffscreenCanvas): void {
  const draw = createDustRenderer(canvas)
  let previous: number | undefined
  let uncovering = false

  /**
   * Draw one frame and ask for the next.
   */
  const step = (now: number): void => {
    time += Math.min(LONGEST_STEP, now - (previous ?? now)) * SPEED
    if (time >= TIMELINE.end) {
      reply('finished')
      return
    }
    draw(time)
    if (!uncovering && time >= TIMELINE.scatter[0]) {
      uncovering = true
      reply('uncovering')
    }
    previous = now
    requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

self.onmessage = ({ data }: MessageEvent<SplashRequest>) => {
  if (data === 'skip') time = Math.max(time, TIMELINE.scatter[0])
  else play(data.canvas)
}
