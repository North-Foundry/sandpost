import { sceneTime, shouldAnimate } from './playback'
import { createSceneRenderer, type Framing, type SceneRenderer } from './sceneRenderer'
import type { SceneName } from './shaderSources'

/**
 * Milliseconds between frames. The pictures are drawn on a coarse grid, where a low rate looks
 * deliberate and leaves the processor alone.
 */
const FRAME_INTERVAL = 1000 / 16

/**
 * A scene on the page with its drawing state.
 */
interface MountedScene {
  root: HTMLElement
  canvas: HTMLCanvasElement
  renderer: SceneRenderer
  framing: Framing
  visible: boolean
  stale: boolean
  /**
   * Seconds since the scene last came on screen.
   */
  time: number
}

/**
 * Read a number from a custom property, so stylesheets frame the scenes for each screen size.
 */
function readNumber(element: HTMLElement, property: string, fallback: number): number {
  const value = Number.parseFloat(getComputedStyle(element).getPropertyValue(property))
  return Number.isFinite(value) ? value : fallback
}

/**
 * Read the text colour of an element as red, green and blue from zero to one. A canvas converts it, since
 * the browser may give a mixed colour in any notation.
 */
function readColor(element: HTMLElement): [number, number, number] {
  const context = new OffscreenCanvas(1, 1).getContext('2d')
  if (!context) return [0, 0, 0]
  context.fillStyle = getComputedStyle(element).color
  context.fillRect(0, 0, 1, 1)
  const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data
  return [red / 255, green / 255, blue / 255]
}

/**
 * Show the prerendered picture instead of the canvas.
 */
function showFallback(root: HTMLElement): void {
  root.dataset.fallback = ''
}

/**
 * Fit the canvas to its frame, one canvas pixel per square of the dither.
 */
function fit(scene: MountedScene): void {
  const size = readNumber(scene.root, '--dither-size', 3)
  const width = Math.max(1, Math.ceil(scene.root.clientWidth / size))
  const height = Math.max(1, Math.ceil(scene.root.clientHeight / size))
  if (scene.canvas.width !== width) scene.canvas.width = width
  if (scene.canvas.height !== height) scene.canvas.height = height
  scene.canvas.style.width = `${width * size}px`
  scene.canvas.style.height = `${height * size}px`
  scene.framing = {
    focus: [readNumber(scene.root, '--focus-x', 0.5), readNumber(scene.root, '--focus-y', 0.5)],
    zoom: readNumber(scene.root, '--zoom', 1),
    dust: readColor(scene.root),
  }
  scene.stale = true
}

/**
 * Start every scene of the page. Aborting the signal, when the visitor leaves the page, stops the
 * drawing and gives the graphics contexts back.
 */
export function mountScenes(signal: AbortSignal): void {
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
  const scenes: MountedScene[] = []
  const observers: (ResizeObserver | IntersectionObserver)[] = []
  let previous = 0
  let request = 0

  /**
   * Draw a scene as it is now.
   */
  function paint(scene: MountedScene): void {
    scene.renderer.draw({ time: sceneTime(scene.time, motionPreference.matches), framing: scene.framing })
    scene.stale = false
  }

  /**
   * Draw what is due, then ask for another frame only while something is moving.
   */
  function tick(now: number): void {
    request = 0
    if (previous && now - previous < FRAME_INTERVAL - 2) {
      schedule()
      return
    }
    const elapsed = previous ? Math.min(now - previous, 200) / 1000 : 0
    let moving = false
    for (const scene of scenes) {
      const animated = shouldAnimate({
        reducedMotion: motionPreference.matches,
        visible: scene.visible,
        pageHidden: document.hidden,
      })
      if (animated) scene.time += elapsed
      moving ||= animated
      if (!scene.visible || !(animated || scene.stale)) continue
      paint(scene)
    }
    previous = moving ? now : 0
    if (moving) schedule()
  }

  /**
   * Ask for one frame, unless one is already on its way.
   */
  function schedule(): void {
    if (!request && !signal.aborted) request = requestAnimationFrame(tick)
  }

  for (const root of document.querySelectorAll<HTMLElement>('[data-scene]')) {
    const canvas = root.querySelector('canvas')
    if (!canvas) continue
    const name = root.dataset.scene as SceneName
    let renderer: SceneRenderer | null = null
    try {
      renderer = createSceneRenderer(canvas, name)
    } catch (error) {
      console.error(`The ${name} scene could not be drawn.`, error)
    }
    if (!renderer) {
      showFallback(root)
      continue
    }
    const scene: MountedScene = { root, canvas, renderer, framing: { focus: [0.5, 0.5], zoom: 1, dust: [0, 0, 0] }, visible: false, stale: true, time: 0 }
    scenes.push(scene)
    canvas.addEventListener('webglcontextlost', () => showFallback(root), { signal })
    const size = new ResizeObserver(() => {
      fit(scene)
      // A canvas loses its picture when its size changes: drawing before the browser shows the page keeps
      // it from blinking, while waiting for the next frame would not.
      if (scene.visible) paint(scene)
      else schedule()
    })
    size.observe(root)
    const visibility = new IntersectionObserver(([entry]) => {
      scene.visible = entry?.isIntersecting ?? false
      if (!scene.visible) {
        // Out of sight it goes back to the start, and plays from there the next time it is seen.
        scene.time = 0
        scene.stale = true
      }
      schedule()
    })
    visibility.observe(root)
    observers.push(size, visibility)
  }

  motionPreference.addEventListener('change', () => {
    for (const scene of scenes) scene.stale = true
    schedule()
  }, { signal })
  document.addEventListener('visibilitychange', schedule, { signal })
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(request)
    for (const observer of observers) observer.disconnect()
    for (const { canvas } of scenes) {
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, { once: true })
}
