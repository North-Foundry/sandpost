import assert from 'node:assert/strict'
import type { ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { describe, onTestFinished, test, vi } from 'vitest'
import type { WireDesktopEvent } from '../../frontend/src/api/desktop'
import { connectServer } from '../src/main/server-connection'
import { RuntimeHost } from '../src/server/host'
import type { NativeRuntime } from '../src/server/native'
import { encodeMessage, frameReader, decodeMessage, serverSocketPath, type AppMessage } from '../src/server/protocol'

/**
 * A runtime with just enough state to observe what the server does with it.
 */
class FakeRuntime {
  smtpAddress = '127.0.0.1:1025'
  httpAddress = '127.0.0.1:1080'
  logDirectory = null
  logLevel = null
  signedIn = false
  remembered = false
  private events: WireDesktopEvent[] = []
  private wake: (() => void) | undefined
  private stopped = false
  private end!: () => void
  private readonly ended = new Promise<void>((resolve) => { this.end = resolve })

  /**
   * Answer with what was asked, to check that values survive the trip.
   */
  async messagesList(...values: unknown[]) { return values }
  /**
   * Return bytes.
   */
  async messageRaw() { return Buffer.from([0, 10, 255]) }
  /**
   * Fail as the Rust addon does.
   */
  async messageGet() { throw Object.assign(new Error('message not found'), { code: 'GenericFailure' }) }
  /**
   * Report the session.
   */
  async session() { return this.signedIn ? { id: 'owner' } : null }
  /**
   * Report the token of a remembered session.
   */
  async rememberedSessionToken() { return this.signedIn && this.remembered ? 'token' : null }
  /**
   * End the session.
   */
  async logout() { this.signedIn = false }
  /**
   * Wait for an event, or the end.
   */
  async nextEvent() {
    while (!this.stopped) {
      const event = this.events.shift()
      if (event) return event
      await new Promise<void>((resolve) => { this.wake = resolve })
    }
    return null
  }
  /**
   * Settle at shutdown.
   */
  async wait() { await this.ended }
  /**
   * Stop.
   */
  async shutdown() {
    this.stopped = true
    this.wake?.()
    this.end()
  }
  /**
   * Produce an event.
   */
  emit(event: WireDesktopEvent) {
    this.events.push(event)
    this.wake?.()
  }
}

/**
 * Run servers in this process where the app expects them, as `server.ts` does in its own.
 */
function environment(build = 'one', prepare?: (runtime: FakeRuntime) => Promise<void>) {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'sandpost-server-'))
  const socketPath = path.join(directory, 'server.sock')
  const runtimes: FakeRuntime[] = []
  const hosts: RuntimeHost[] = []
  onTestFinished(() => {
    for (const host of hosts) host.stop()
    rmSync(directory, { recursive: true, force: true })
  })

  /**
   * Start a server, answering like the process that would hold it.
   */
  const start = (): ChildProcess => {
    const child = new EventEmitter()
    const host = new RuntimeHost(build)
    const runtime = new FakeRuntime()
    const connections = new Set<import('node:net').Socket>()
    const listener: Server = createServer((socket) => {
      connections.add(socket)
      host.accept(socket)
    })
    hosts.push(host)
    runtimes.push(runtime)
    rmSync(socketPath, { force: true })
    listener.listen(socketPath)
    void (prepare?.(runtime) ?? Promise.resolve()).then(() => host.start(runtime as unknown as NativeRuntime), (error: Error) => host.fail(error.message))
    void host.finished.then(async (failure) => {
      await runtime.shutdown()
      listener.close()
      for (const connection of connections) connection.destroy()
      child.emit('exit', failure === null ? 0 : 1, null)
    })
    return child as ChildProcess
  }
  return { launch: { socketPath, build, start: vi.fn(start) }, runtimes, hosts }
}

describe.skipIf(process.platform === 'win32')('server process', () => {
  test('values, bytes and errors cross to the app as they are', async () => {
    const { launch } = environment()
    const runtime = await connectServer(launch)
    assert.equal(runtime.smtpAddress, '127.0.0.1:1025')
    assert.deepEqual(await runtime.messagesList(undefined, 3, undefined), [undefined, 3, undefined])
    const raw = await runtime.messageRaw('id')
    assert.ok(Buffer.isBuffer(raw))
    assert.deepEqual([...raw], [0, 10, 255])
    await assert.rejects(runtime.messageGet('id'), { message: 'message not found', code: 'GenericFailure' })
  })

  test('only the runtime operations can be called', async () => {
    const { launch } = environment()
    const runtime = await connectServer(launch) as unknown as Record<string, unknown>
    for (const name of ['constructor', 'emit']) assert.equal(Object.hasOwn(runtime, name), name === 'emit')
    assert.equal('then' in runtime, false)
  })

  test('a server asked to keep running is found again by the next app', async () => {
    const { launch, runtimes } = environment()
    const first = await connectServer(launch)
    first.keepRunning(true)
    await first.disconnect()
    await first.wait()

    const second = await connectServer(launch)
    assert.equal(launch.start.mock.calls.length, 1)
    const event = second.nextEvent()
    runtimes[0].emit({ type: 'resync' })
    assert.deepEqual(await event, { type: 'resync' })
  })

  test('a server nobody asked to keep ends with its app', async () => {
    const { launch, hosts } = environment()
    const runtime = await connectServer(launch)
    await runtime.disconnect()
    assert.equal(await hosts[0].finished, null)
  })

  test('leaving signs out, unless the user is remembered', async () => {
    const { launch, runtimes } = environment()
    for (const remembered of [false, true]) {
      const runtime = await connectServer(launch)
      runtime.keepRunning(true)
      Object.assign(runtimes[0], { signedIn: true, remembered })
      await runtime.session()
      await runtime.disconnect()
      if (remembered) await new Promise((resolve) => setTimeout(resolve, 20))
      await vi.waitFor(() => assert.equal(runtimes[0].signedIn, remembered))
    }
  })

  test('shutdown stops the server and ends the wait for events', async () => {
    const { launch, hosts } = environment()
    const runtime = await connectServer(launch)
    runtime.keepRunning(true)
    const event = runtime.nextEvent()
    await runtime.shutdown()
    assert.equal(await event, null)
    assert.equal(await hosts[0].finished, null)
    await assert.rejects(runtime.session(), /has stopped/)
  })

  test('a server of another build is replaced', async () => {
    const { launch, hosts } = environment('old')
    const old = await connectServer(launch)
    old.keepRunning(true)
    await old.disconnect()
    const signal = vi.spyOn(process, 'kill').mockImplementation(() => { hosts[0].stop(); return true })
    onTestFinished(() => signal.mockRestore())
    await connectServer({ ...launch, build: 'new' })
    assert.deepEqual(signal.mock.calls, [[process.pid, 'SIGTERM']])
    assert.equal(launch.start.mock.calls.length, 2)
  })

  test('the app learns why the server did not start, or stopped', async () => {
    const failing = environment('one', async () => { throw new Error('database is damaged') })
    await assert.rejects(connectServer(failing.launch), /database is damaged/)

    const { launch, runtimes } = environment()
    const runtime = await connectServer(launch)
    await runtimes[0].shutdown()
    await assert.rejects(runtime.wait(), /listener stopped unexpectedly/)
  })
})

test('frames survive any split', () => {
  const messages: AppMessage[] = [{ kind: 'stop' }, { kind: 'call', identifier: 1, method: 'x', values: ['y'.repeat(300)] }]
  const bytes = Buffer.concat(messages.map(encodeMessage))
  for (const size of [1, 3, 7, bytes.length]) {
    const received: AppMessage[] = []
    const read = frameReader((payload) => received.push(decodeMessage<AppMessage>(payload)))
    for (let start = 0; start < bytes.length; start += size) read(bytes.subarray(start, start + size))
    assert.deepEqual(received, messages, String(size))
  }
})

test('the socket stays in the user data folder while its path fits', () => {
  assert.equal(serverSocketPath('/data'), path.join('/data', 'server.sock'))
  const long = serverSocketPath(`/${'x'.repeat(120)}`)
  assert.ok(long.startsWith(os.tmpdir()))
  assert.notEqual(long, serverSocketPath(`/${'y'.repeat(120)}`))
})
