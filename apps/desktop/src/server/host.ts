import type { Socket } from 'node:net'
import { log } from '../logging/app-log'
import type { NativeRuntime } from './native'
import { decodeMessage, encodeGreeting, encodeMessage, frameReader, type AppMessage, type Greeting, type ServerMessage } from './protocol'

/**
 * What the server decides by itself, so no app may call it.
 */
const reservedMethods = new Set(['constructor', 'nextEvent', 'cancelEvents', 'shutdown', 'wait'])

/**
 * How long a server nobody asked to keep waits for an app, which may have died while starting it.
 */
const ABANDONED_AFTER = 30_000

/**
 * How long a server that could not start waits for the app to come and read why.
 */
const FAILURE_KEPT_FOR = 5_000

/**
 * List the runtime's operations an app may call.
 */
function callableMethods(runtime: NativeRuntime): string[] {
  const prototype = Object.getPrototypeOf(runtime) as object
  return Object.entries(Object.getOwnPropertyDescriptors(prototype))
    .filter(([name, descriptor]) => typeof descriptor.value === 'function' && !reservedMethods.has(name))
    .map(([name]) => name)
}

/**
 * Describe any thrown value.
 */
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Lends one Rust runtime to the app, and outlives it when asked to: the app can quit and find the
 * same server again. Without that request the server ends with the app, however the app ended.
 */
export class RuntimeHost {
  /**
   * Settles when the server must stop, with the failure that caused it, if any.
   */
  readonly finished: Promise<string | null>

  private finish!: (failure: string | null) => void
  private readonly apps = new Set<Socket>()
  private readonly waiting = new Set<Socket>()
  private runtime: NativeRuntime | undefined
  private greeting: Greeting | undefined
  private methods = new Set<string>()
  private keepRunning = false
  private stopping = false
  private abandoned: NodeJS.Timeout | undefined

  constructor(private readonly build: string) {
    this.finished = new Promise((resolve) => { this.finish = resolve })
  }

  /**
   * Take a connection. Before the runtime is ready the greeting waits; while stopping it never comes,
   * and the connection closes with the process, which tells the app that the data is free.
   */
  accept(socket: Socket): void {
    // A connection that breaks is followed by `close`, handled below.
    socket.on('error', () => {})
    if (this.stopping) return
    if (this.greeting) {
      this.greet(socket)
      if (this.greeting.state === 'failed') this.stop(this.greeting.message)
    } else {
      this.waiting.add(socket)
      socket.once('close', () => this.waiting.delete(socket))
    }
  }

  /**
   * Offer a started runtime, forwarding its events until it stops.
   */
  start(runtime: NativeRuntime): void {
    if (this.stopping) return
    this.runtime = runtime
    const methods = callableMethods(runtime)
    this.methods = new Set(methods)
    this.greetAll({
      state: 'ready', build: this.build, process: process.pid, methods,
      smtpAddress: runtime.smtpAddress, httpAddress: runtime.httpAddress,
      logDirectory: runtime.logDirectory, logLevel: runtime.logLevel,
    })
    if (!this.apps.size) this.abandoned = setTimeout(() => this.stop(), ABANDONED_AFTER)
    void Promise.race([this.forwardEvents(runtime), runtime.wait()]).then(
      () => this.fail('Sandpost listener stopped unexpectedly'),
      (error: unknown) => this.fail(describe(error)),
    )
  }

  /**
   * Tell the app why the server cannot run, or no longer can, then stop.
   */
  fail(message: string): void {
    if (this.stopping) return
    if (this.greeting) {
      this.broadcast({ kind: 'failure', message })
      this.stop(message)
      return
    }
    this.greetAll({ state: 'failed', message })
    if (this.apps.size) this.stop(message)
    else this.abandoned = setTimeout(() => this.stop(message), FAILURE_KEPT_FOR)
  }

  /**
   * Stop serving. The runtime is shut down by whoever awaits `finished`.
   */
  stop(failure: string | null = null): void {
    if (this.stopping) return
    this.stopping = true
    clearTimeout(this.abandoned)
    this.finish(failure)
  }

  /**
   * Set the greeting and send it to the connections that were waiting for it.
   */
  private greetAll(greeting: Greeting): void {
    this.greeting = greeting
    const waiting = [...this.waiting]
    this.waiting.clear()
    for (const socket of waiting) this.greet(socket)
  }

  /**
   * Greet an app and serve its requests until it leaves.
   */
  private greet(socket: Socket): void {
    clearTimeout(this.abandoned)
    this.apps.add(socket)
    log.info('server', 'app connected', { apps: this.apps.size })
    socket.on('data', frameReader((payload) => { void this.receive(socket, decodeMessage<AppMessage>(payload)) }))
    socket.once('close', () => { void this.leave(socket) })
    socket.write(encodeGreeting(this.greeting!))
  }

  /**
   * Carry out one request.
   */
  private async receive(socket: Socket, message: AppMessage): Promise<void> {
    if (message.kind === 'stop') return this.stop()
    if (message.kind === 'keep-running') {
      this.keepRunning = message.enabled
      return
    }
    const { identifier, method, values } = message
    try {
      if (!this.methods.has(method)) throw new Error(`Unknown operation: ${method}`)
      const operations = this.runtime as unknown as Record<string, (...values: unknown[]) => unknown>
      this.send(socket, { kind: 'result', identifier, value: await operations[method](...values) })
    } catch (error) {
      const { code } = error as { code?: unknown }
      this.send(socket, { kind: 'error', identifier, message: describe(error), code: typeof code === 'string' ? code : undefined })
    }
  }

  /**
   * Forget an app that left. Its session ends with it unless the user chose to be remembered.
   */
  private async leave(socket: Socket): Promise<void> {
    this.apps.delete(socket)
    log.info('server', 'app left', { apps: this.apps.size, keepRunning: this.keepRunning })
    if (this.apps.size || this.stopping) return
    if (!this.keepRunning) return this.stop()
    try {
      if (await this.runtime?.session() && !await this.runtime?.rememberedSessionToken()) await this.runtime?.logout()
    } catch (error) { this.fail(describe(error)) }
  }

  /**
   * Pass every event to the connected apps. This is the runtime's only reader, so no event is lost to
   * an app that has left.
   */
  private async forwardEvents(runtime: NativeRuntime): Promise<void> {
    while (true) {
      const event = await runtime.nextEvent()
      if (!event) return
      this.broadcast({ kind: 'event', event })
    }
  }

  /**
   * Send a message to every connected app.
   */
  private broadcast(message: ServerMessage): void {
    for (const socket of this.apps) this.send(socket, message)
  }

  /**
   * Send a message to an app that may have just left.
   */
  private send(socket: Socket, message: ServerMessage): void {
    if (socket.writable) socket.write(encodeMessage(message))
  }
}
