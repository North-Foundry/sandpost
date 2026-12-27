import type { App } from 'vue'

/**
 * Where an error of the interface is written: beside the logs of the app or of the server.
 */
export type SendErrorReport = (message: string, stack?: string) => Promise<unknown>

/**
 * What browsers say when an observed element changes size again within a frame. Nothing fails: the rest is
 * measured in the next frame.
 */
const HARMLESS = /^ResizeObserver loop/

/**
 * Report the interface's unexpected errors, which would otherwise stay in the browser's console. They
 * still appear there, and a report that fails is not reported in turn.
 */
export function reportErrors(app: App, send: SendErrorReport, target: Window = window): void {
  /**
   * Send one error, with the part of the interface it came from.
   */
  const report = (error: unknown, origin: string): void => {
    const known = error instanceof Error
    void send(`${origin}: ${known ? `${error.name}: ${error.message}` : String(error)}`, known ? error.stack : undefined).catch(() => {})
  }

  app.config.errorHandler = (error, _instance, origin) => {
    console.error(error)
    report(error, `Vue ${origin}`)
  }
  target.addEventListener('error', (event) => {
    if (!HARMLESS.test(event.message)) report(event.error ?? event.message, 'Uncaught error')
  })
  target.addEventListener('unhandledrejection', (event) => report(event.reason, 'Unhandled rejection'))
}
