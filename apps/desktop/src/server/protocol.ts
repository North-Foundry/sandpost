import { createHash } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { deserialize, serialize } from 'node:v8'
import type { WireDesktopEvent } from '../../../frontend/src/api/desktop'

/**
 * The first thing the server says to each app that connects. It travels as JSON, so an app can read
 * it from a server of another version, which it then replaces.
 */
export type Greeting = {
  state: 'ready'

  /**
   * The build the server runs; the app keeps only a server of its own build.
   */
  build: string
  process: number
  methods: string[]
  smtpAddress: string | null
  httpAddress: string
  logDirectory: string | null
  logLevel: string | null
} | {
  state: 'failed'
  message: string
}

/**
 * What the app asks of the server after the greeting.
 */
export type AppMessage =
  | { kind: 'call'; identifier: number; method: string; values: unknown[] }
  | { kind: 'keep-running'; enabled: boolean }
  | { kind: 'stop' }

/**
 * What the server tells the app after the greeting.
 */
export type ServerMessage =
  | { kind: 'result'; identifier: number; value: unknown }
  | { kind: 'error'; identifier: number; message: string; code?: string }
  | { kind: 'event'; event: WireDesktopEvent }
  | { kind: 'failure'; message: string }

/**
 * The longest path macOS accepts for a socket, without its final zero byte.
 */
const LONGEST_SOCKET_PATH = 103

const LENGTH_BYTES = 4

/**
 * Where the server of a user data folder listens: inside it, or in the user's own temporary folder
 * when that path is too long for a socket.
 */
export function serverSocketPath(userData: string): string {
  const inside = path.join(userData, 'server.sock')
  if (Buffer.byteLength(inside) <= LONGEST_SOCKET_PATH) return inside
  const name = createHash('sha256').update(userData).digest('hex').slice(0, 16)
  return path.join(os.tmpdir(), `sandpost-${name}.sock`)
}

/**
 * Prefix a payload with its length.
 */
function frame(payload: Buffer): Buffer {
  const length = Buffer.alloc(LENGTH_BYTES)
  length.writeUInt32BE(payload.length)
  return Buffer.concat([length, payload])
}

/**
 * Frame the greeting.
 */
export function encodeGreeting(greeting: Greeting): Buffer {
  return frame(Buffer.from(JSON.stringify(greeting)))
}

/**
 * Read a greeting's payload.
 */
export function decodeGreeting(payload: Buffer): Greeting {
  return JSON.parse(payload.toString()) as Greeting
}

/**
 * Frame a message, keeping bytes and missing arguments as they are.
 */
export function encodeMessage(message: AppMessage | ServerMessage): Buffer {
  return frame(serialize(message))
}

/**
 * Read a message's payload.
 */
export function decodeMessage<Message extends AppMessage | ServerMessage>(payload: Buffer): Message {
  return deserialize(payload) as Message
}

/**
 * Build the function that takes a socket's chunks, cut anywhere, and passes on each complete payload.
 */
export function frameReader(receive: (payload: Buffer) => void): (chunk: Buffer) => void {
  let chunks: Buffer[] = []
  let available = 0
  return (chunk) => {
    chunks.push(chunk)
    available += chunk.length
    while (available >= LENGTH_BYTES) {
      if (chunks[0].length < LENGTH_BYTES) chunks = [Buffer.concat(chunks)]
      const end = LENGTH_BYTES + chunks[0].readUInt32BE()
      if (available < end) return
      const bytes = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks)
      chunks = bytes.length > end ? [bytes.subarray(end)] : []
      available -= end
      receive(bytes.subarray(LENGTH_BYTES, end))
    }
  }
}
