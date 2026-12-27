import type { WireDesktopEvent } from '../../../frontend/src/api/desktop'
import type { DesktopRuntime } from '../main/ipc'

/**
 * The whole Rust runtime: what IPC exposes, plus sessions, events and shutdown, which the interface never reaches.
 */
export interface NativeRuntime extends DesktopRuntime {
  rememberedSessionToken(): Promise<string | null>
  restoreSession(token: string): Promise<unknown>
  nextEvent(): Promise<WireDesktopEvent | null>
  cancelEvents(): void
  shutdown(): Promise<void>
  wait(): Promise<void>
  readonly smtpAddress: string | null
  readonly httpAddress: string

  /**
   * Where log files are; null when the configuration wants none.
   */
  readonly logDirectory: string | null

  /**
   * The most detailed level to write, such as `INFO`; null when nothing is.
   */
  readonly logLevel: string | null
}

/**
 * What the compiled Rust addon exports.
 */
export interface NativeAddon {
  NativeRuntime: { start(frontendDirectory?: string): Promise<NativeRuntime> }
}
