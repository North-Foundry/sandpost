import { rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { RuntimeHost } from './host'
import type { NativeAddon, NativeRuntime } from './native'

/*
 * The macOS server process: Electron's executable running as plain Node.js, with the Rust runtime and
 * no window. macOS shows the app as running in the background while this process outlives it.
 */

const [socketPath, addonPath, frontendDirectory, build] = process.argv.slice(2)
delete process.env.ELECTRON_RUN_AS_NODE

const host = new RuntimeHost(build)
const listener = createServer((socket) => host.accept(socket))
listener.on('error', (error) => host.fail(error.message))

// The app starts a server only when nobody answers here, so a file left behind belongs to a dead one.
rmSync(socketPath, { force: true })
// The socket gives full access to the mail: only this user may open it.
const previousMask = process.umask(0o177)
listener.listen(socketPath)
process.umask(previousMask)

for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.on(signal, () => host.stop())

let runtime: NativeRuntime | undefined
let failure: string | null = null
try {
  const addon = createRequire(import.meta.url)(addonPath) as NativeAddon
  runtime = await addon.NativeRuntime.start(frontendDirectory || undefined)
  host.start(runtime)
} catch (error) {
  host.fail(error instanceof Error ? error.message : String(error))
}
failure = await host.finished
await runtime?.shutdown().catch((error: unknown) => { failure ??= String(error) })
rmSync(socketPath, { force: true })
// Connections stay open until here: their end tells the app that the data is free.
process.exit(failure === null ? 0 : 1)
