import { envelopeTime } from '../scenes/playback'
import { drawEnvelopeScene, envelopeScenes, type EnvelopeSceneName } from './envelopeScenes'

/**
 * Milliseconds between frames: a low rate suits the coarse grid.
 */
const FRAME_INTERVAL = 45

/**
 * Milliseconds between the starts of pictures that come on screen together.
 */
const STAGGER = 220

/**
 * Play each picture of the feature list once when it comes on screen, and again when it is pointed at
 * or tapped. Under reduced motion every picture shows its closing pose and stays still. Aborting the
 * signal, when the visitor leaves the page, stops the drawing.
 */
export function mountEnvelopes(signal: AbortSignal): void {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const canvases = [...document.querySelectorAll<HTMLCanvasElement>('canvas[data-envelope]')]
  const started = new Map<HTMLCanvasElement, number>()
  let request = 0
  let previous = 0

  /**
   * Draw one picture at the given seconds and report whether it has reached its closing pose.
   */
  function draw(canvas: HTMLCanvasElement, elapsed: number): boolean {
    const name = canvas.dataset.envelope as EnvelopeSceneName
    const { length } = envelopeScenes[name]
    const context = canvas.getContext('2d')
    const time = envelopeTime(elapsed, length, reducedMotion.matches)
    if (context) drawEnvelopeScene(context, name, time)
    return time === length
  }

  /**
   * Advance the pictures that are playing, and ask for another frame while any is left.
   */
  function tick(now: number): void {
    request = 0
    if (now - previous >= FRAME_INTERVAL) {
      previous = now
      for (const [canvas, start] of started) if (draw(canvas, (now - start) / 1000)) started.delete(canvas)
    }
    schedule()
  }

  /**
   * Ask for one frame, unless nothing plays or one is already on its way.
   */
  function schedule(): void {
    if (!request && started.size && !signal.aborted) request = requestAnimationFrame(tick)
  }

  /**
   * Start a picture after a delay in milliseconds, unless it is playing or must stand still.
   */
  function play(canvas: HTMLCanvasElement, delay = 0): void {
    if (reducedMotion.matches || started.has(canvas)) return
    started.set(canvas, performance.now() + delay)
    schedule()
  }

  const screen = new IntersectionObserver((entries) => {
    const arrived = entries.filter((entry) => entry.isIntersecting)
    arrived.forEach(({ target }, index) => {
      screen.unobserve(target)
      play(target as HTMLCanvasElement, index * STAGGER)
    })
  }, { threshold: 0.7 })

  for (const canvas of canvases) {
    draw(canvas, 0)
    screen.observe(canvas)
    canvas.addEventListener('pointerenter', ({ pointerType }) => {
      if (pointerType === 'mouse') play(canvas)
    }, { signal })
    canvas.addEventListener('click', () => play(canvas), { signal })
  }

  reducedMotion.addEventListener('change', () => {
    if (!reducedMotion.matches) return
    started.clear()
    for (const canvas of canvases) draw(canvas, 0)
  }, { signal })
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(request)
    screen.disconnect()
  }, { once: true })
}
