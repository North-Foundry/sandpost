import { rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { log } from '../logging/app-log'
import { recordCrash } from '../logging/crash'
import { RuntimeHost } from './host'
import type { NativeAddon, NativeRuntime } from './native'

/*
 * The macOS server process: Electron's executable running as plain Node.js, with the Rust runtime and
 * no window. macOS shows the app as running in the background while this process outlives it.
 */

const [socketPath, addonPath, frontendDirectory, build, defaultLogDirectory] = process.argv.slice(2)
delete process.env.ELECTRON_RUN_AS_NODE

process.on('uncaughtException', (error) => {
  log.fatal('server', 'The server failed unexpectedly', error, defaultLogDirectory)
  if (log.location) recordCrash(log.location, 'uncaught-error', error.message, build)
  process.exit(1)
})
process.on('unhandledRejection', (error) => log.error('server', 'A failure was not handled', error))
log.info('server', 'server process starting', { build })

const host = new RuntimeHost(build)
const listener = createServer((socket) => host.accept(socket))
listener.on('error', (error) => host.fail(error.message))

// The app starts a server only when nobody answers here, so a file left behind belongs to a dead one.
rmSync(socketPath, { force: true })
// The socket gives full access to the mail: only this user may open it.
const previousMask = process.umask(0o177)
listener.listen(socketPath)
process.umask(previousMask)

for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.on(signal, () => {
  log.info('server', 'stop requested', { signal })
  host.stop()
})

let runtime: NativeRuntime | undefined
let failure: string | null = null
try {
  const addon = createRequire(import.meta.url)(addonPath) as NativeAddon
  runtime = await addon.NativeRuntime.start(frontendDirectory || undefined)
  log.open(runtime.logDirectory, runtime.logLevel)
  host.start(runtime)
} catch (error) {
  log.error('server', 'The runtime did not start', error)
  log.open(defaultLogDirectory)
  host.fail(error instanceof Error ? error.message : String(error))
}
failure = await host.finished
await runtime?.shutdown().catch((error: unknown) => { failure ??= String(error) })
rmSync(socketPath, { force: true })
if (failure === null) log.info('server', 'server process stopped')
else log.error('server', 'server process stopped after a failure', failure)
await log.close()
// Connections stay open until here: their end tells the app that the data is free.
process.exit(failure === null ? 0 : 1)
