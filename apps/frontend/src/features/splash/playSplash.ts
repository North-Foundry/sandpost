import { COVER_COLOR } from './cover'
import { TIMELINE } from './dust'
import type { SplashReply, SplashRequest } from './splash.worker'

const PLAYED_KEY = 'sandpost.splashPlayed'

/**
 * Where this device remembers whether the animation is wanted; it is until someone turns it off.
 */
export const SPLASH_STORAGE_KEY = 'sandpost.splash'

/**
 * Report whether the animation should play: once for each launch of the desktop app, in its first
 * window, and never for who turned it off in the settings, asked the system for less motion or while
 * nobody can see it. Reloading that window does not play it again.
 */
export function shouldPlaySplash(): boolean {
  if (!window.sandpost?.firstWindow) return false
  if (localStorage.getItem(SPLASH_STORAGE_KEY) === 'false') return false
  if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  if (sessionStorage.getItem(PLAYED_KEY)) return false
  sessionStorage.setItem(PLAYED_KEY, '1')
  return true
}

/**
 * Cover the window with the dust that forms the mark, then turns it into gold that blows away over
 * the app. A worker draws it, so the app loading behind it cannot make it stutter. A click or a key
 * goes straight to the end. Resolves once the cover is gone.
 */
export function playSplash(): Promise<void> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(window.innerWidth * window.devicePixelRatio)
  canvas.height = Math.round(window.innerHeight * window.devicePixelRatio)
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'position:fixed;inset:0;z-index:2147483647;width:100%;height:100%'
  canvas.style.background = COVER_COLOR
  const worker = new Worker(new URL('./splash.worker.ts', import.meta.url), { type: 'module' })

  return new Promise((resolve) => {
    /**
     * Send the worker a message.
     */
    const send = (message: SplashRequest, transfer: Transferable[] = []): void => worker.postMessage(message, transfer)

    /**
     * Jump to the gold that uncovers the app.
     */
    const skip = (event: Event): void => {
      event.preventDefault()
      event.stopPropagation()
      send('skip')
    }

    /**
     * Remove the cover and everything that kept it going.
     */
    const finish = (): void => {
      clearTimeout(limit)
      worker.terminate()
      document.removeEventListener('visibilitychange', finish)
      window.removeEventListener('keydown', skip, true)
      canvas.remove()
      resolve()
    }

    /*
     * An animation that cannot start or stops drawing must not keep the window covered.
     */
    const limit = setTimeout(finish, TIMELINE.end * 2)
    worker.onerror = finish
    worker.onmessage = ({ data }: MessageEvent<SplashReply>) => {
      if (data === 'finished') finish()
      // Only now: earlier the app would show through until the first frame reaches the screen.
      else canvas.style.background = 'none'
    }
    document.addEventListener('visibilitychange', finish)
    window.addEventListener('keydown', skip, true)
    canvas.addEventListener('pointerdown', skip)

    document.body.append(canvas)
    const offscreen = canvas.transferControlToOffscreen()
    send({ canvas: offscreen }, [offscreen])
  })
}

/*
 * While developing, a change to the animation reloads the window; let it play again after that.
 */
if (import.meta.hot) {
  import.meta.hot.on('vite:beforeFullReload', ({ triggeredBy }) => {
    if (triggeredBy?.includes('/features/splash/')) sessionStorage.removeItem(PLAYED_KEY)
  })
}
