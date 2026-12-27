import { spawn, type ChildProcess } from 'node:child_process'
import { createConnection, type Socket } from 'node:net'
import type { WireDesktopEvent } from '../../../frontend/src/api/desktop'
import type { NativeRuntime } from '../server/native'
import { decodeGreeting, decodeMessage, encodeMessage, frameReader, type AppMessage, type Greeting, type ServerMessage } from '../server/protocol'

/**
 * How long a server that was already running may take to answer, or to stop.
 */
const RUNNING_SERVER_TIMEOUT = 30_000
const RETRY_INTERVAL = 50

/**
 * How to find the server, and how to start it when it is not running.
 */
export interface ServerLaunch {
  socketPath: string

  /**
   * Identifies the build: a server of another one is replaced.
   */
  build: string

  /**
   * Start the server process.
   */
  start(): ChildProcess
}

/**
 * The Rust runtime of the server process, used as if it lived in this one.
 */
export interface RemoteRuntime extends NativeRuntime {
  /**
   * Choose whether the server outlives this app.
   */
  keepRunning(enabled: boolean): void

  /**
   * Leave the server, which goes on only if asked to.
   */
  disconnect(): Promise<void>
}

/**
 * Start Electron's executable as Node.js on the server script, in a session of its own so that it
 * survives the app.
 */
export function startServerProcess(script: string, values: string[]): ChildProcess {
  const child = spawn(process.execPath, [script, ...values], {
    detached: true, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })
  child.unref()
  return child
}

/**
 * Use the running server of this build, or start one, first stopping one of another build.
 */
export async function connectServer(launch: ServerLaunch): Promise<RemoteRuntime> {
  const running = await openSocket(launch.socketPath)
  if (running) {
    const frames = new Frames(running)
    const greeting = await withinTimeout(frames.greeting, running)
    if (greeting?.state === 'ready' && greeting.build === launch.build) return remoteRuntime(running, frames, greeting)
    if (greeting?.state === 'ready' && !running.destroyed) process.kill(greeting.process, 'SIGTERM')
    await withinTimeout(closed(running), running)
  }

  const child = launch.start()
  let exit: string | undefined
  child.once('error', (error) => { exit = error.message })
  child.once('exit', (code, signal) => { exit ??= `The Sandpost server exited with ${code ?? signal}` })
  while (true) {
    const socket = await openSocket(launch.socketPath)
    if (socket) {
      const frames = new Frames(socket)
      const greeting = await frames.greeting
      if (greeting?.state === 'ready') return remoteRuntime(socket, frames, greeting)
      socket.destroy()
      throw new Error(greeting?.message ?? 'The Sandpost server stopped while starting')
    }
    if (exit !== undefined) throw new Error(exit)
    await new Promise((resolve) => setTimeout(resolve, RETRY_INTERVAL))
  }
}

/**
 * Connect to the server, or find that nobody listens.
 */
function openSocket(socketPath: string): Promise<Socket | null> {
  return new Promise((resolve) => {
    const socket = createConnection(socketPath)
    socket.once('connect', () => resolve(socket))
    socket.on('error', () => resolve(null))
  })
}

/**
 * Wait for a connection to end, which a stopping server does last.
 */
function closed(socket: Socket): Promise<void> {
  if (socket.closed) return Promise.resolve()
  socket.resume()
  return new Promise((resolve) => { socket.once('close', () => resolve()) })
}

/**
 * What the server sends on one connection: the greeting, then messages, kept until someone takes them.
 */
class Frames {
  /**
   * The greeting, or null when the server leaves without one.
   */
  readonly greeting: Promise<Greeting | null>

  private readonly early: Buffer[] = []
  private receive = (payload: Buffer): void => { this.early.push(payload) }

  constructor(socket: Socket) {
    this.greeting = new Promise((resolve) => {
      let greeted = false
      socket.on('data', frameReader((payload) => {
        if (greeted) return this.receive(payload)
        greeted = true
        resolve(decodeGreeting(payload))
      }))
      socket.once('close', () => resolve(null))
    })
  }

  /**
   * Take the messages, starting with those that came right after the greeting.
   */
  forEach(receive: (payload: Buffer) => void): void {
    this.receive = receive
    for (const payload of this.early.splice(0)) receive(payload)
  }
}

/**
 * Give up on a server that was already running and does not answer.
 */
async function withinTimeout<Value>(answer: Promise<Value>, socket: Socket): Promise<Value> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([answer, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        socket.destroy()
        reject(new Error('The Sandpost server running in the background does not answer'))
      }, RUNNING_SERVER_TIMEOUT)
    })])
  } finally { clearTimeout(timer) }
}

/**
 * Present a greeted connection as the runtime itself.
 */
function remoteRuntime(socket: Socket, frames: Frames, greeting: Extract<Greeting, { state: 'ready' }>): RemoteRuntime {
  const calls = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
  const events: WireDesktopEvent[] = []
  let nextIdentifier = 0
  let wakeReader: (() => void) | undefined
  let eventsCancelled = false
  let leaving = false
  let failure: string | undefined

  const ended = new Promise<void>((resolve) => {
    socket.once('close', () => {
      eventsCancelled = true
      wakeReader?.()
      for (const call of calls.values()) call.reject(new Error('Sandpost runtime has stopped'))
      calls.clear()
      resolve()
    })
  })

  frames.forEach((payload) => {
    const message = decodeMessage<ServerMessage>(payload)
    if (message.kind === 'event') {
      events.push(message.event)
      wakeReader?.()
      return
    }
    if (message.kind === 'failure') {
      failure = message.message
      return
    }
    const call = calls.get(message.identifier)
    calls.delete(message.identifier)
    if (message.kind === 'result') call?.resolve(message.value)
    else call?.reject(Object.assign(new Error(message.message), message.code === undefined ? {} : { code: message.code }))
  })

  /**
   * Send a message, unless the connection has ended.
   */
  const send = (message: AppMessage): void => { if (socket.writable) socket.write(encodeMessage(message)) }

  /**
   * Run an operation in the server.
   */
  const call = (method: string, values: unknown[]): Promise<unknown> => new Promise((resolve, reject) => {
    if (!socket.writable) return reject(new Error('Sandpost runtime has stopped'))
    const identifier = nextIdentifier++
    calls.set(identifier, { resolve, reject })
    send({ kind: 'call', identifier, method, values })
  })

  const operations = Object.fromEntries(greeting.methods.map((method) => [method, (...values: unknown[]) => call(method, values)]))
  return Object.assign(operations as unknown as NativeRuntime, {
    smtpAddress: greeting.smtpAddress,
    httpAddress: greeting.httpAddress,
    logDirectory: greeting.logDirectory,
    logLevel: greeting.logLevel,

    /**
     * Wait for the next event; null once events are cancelled or the server is gone.
     */
    async nextEvent(): Promise<WireDesktopEvent | null> {
      while (!eventsCancelled) {
        const event = events.shift()
        if (event) return event
        await new Promise<void>((resolve) => { wakeReader = resolve })
      }
      return null
    },

    /**
     * End the wait for events.
     */
    cancelEvents(): void {
      eventsCancelled = true
      wakeReader?.()
    },

    /**
     * Stop the server and wait until it has released the data.
     */
    async shutdown(): Promise<void> {
      leaving = true
      send({ kind: 'stop' })
      await ended
    },

    /**
     * Settle when the connection ends, failing unless this app ended it.
     */
    async wait(): Promise<void> {
      await ended
      if (!leaving) throw new Error(failure ?? 'The Sandpost server stopped unexpectedly')
    },

    /**
     * Choose whether the server outlives this app.
     */
    keepRunning(enabled: boolean): void {
      send({ kind: 'keep-running', enabled })
    },

    /**
     * Leave the server.
     */
    async disconnect(): Promise<void> {
      leaving = true
      socket.end()
      await ended
    },
  })
}
