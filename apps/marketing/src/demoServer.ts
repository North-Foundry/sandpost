import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createTransport, type Transporter } from 'nodemailer'
import { repositoryRoot } from './files.ts'
import {
  MESSAGES,
  messageHtml,
  OWNER,
  PERSONAS,
  SCOPES,
  SMART_FOLDERS,
  USERS,
  type SampleMessage
} from './sampleData.ts'

/**
 * A running Sandpost filled with the sample data. Stopping it deletes everything it stored.
 */
export interface DemoServer {
  url: string
  credentials: { email: string; password: string }
  /**
   * Install the spam engine at the first call; later calls wait for the same installation.
   */
  installSpamEngine: () => Promise<void>
  /**
   * Send one more message, as the sample application would while someone is looking.
   */
  send: (message: SampleMessage) => Promise<void>
  stop: () => Promise<void>
}

/**
 * Call the HTTP API and return the decoded response, or fail with its body.
 */
type ApiCall = (method: string, path: string, body?: unknown) => Promise<unknown>

/**
 * Build the function that calls the HTTP API at `url`, as the user of `token` once there is one.
 */
function createApiCall(url: string, token?: string): ApiCall {
  return async (method, path, body) => {
    const response = await fetch(`${url}/api/v1/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
    const text = await response.text()
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`)
    return text ? JSON.parse(text) : undefined
  }
}

/**
 * Find the Sandpost executable to photograph: `SANDPOST_BINARY`, or the latest local build.
 */
function findExecutable(): string {
  if (process.env.SANDPOST_BINARY) return process.env.SANDPOST_BINARY
  const builds = ['debug', 'release']
    .map((profile) => join(repositoryRoot, 'target', profile, process.platform === 'win32' ? 'sandpost.exe' : 'sandpost'))
    .filter((path) => existsSync(path))
    .sort((first, second) => statSync(second).mtimeMs - statSync(first).mtimeMs)
  if (!builds[0]) throw new Error('Sandpost is not built: run `yarn run sandpost-cli:build` first')
  return builds[0]
}

/**
 * Poll until `read` returns a value, or fail after `seconds`.
 */
async function waitFor<Value>(
  description: string,
  seconds: number,
  read: () => Value | undefined | Promise<Value | undefined>
): Promise<Value> {
  for (const deadline = Date.now() + seconds * 1000; Date.now() < deadline; await sleep(100)) {
    const value = await read()
    if (value !== undefined) return value
  }
  throw new Error(`Timed out waiting for ${description}`)
}

/**
 * Ask the operating system for two different free ports, for HTTP and SMTP.
 */
async function findFreePorts(): Promise<[number, number]> {
  const servers = [createServer().listen(0, '127.0.0.1'), createServer().listen(0, '127.0.0.1')]
  await Promise.all(servers.map((server) => once(server, 'listening')))
  const [http, smtp] = servers.map((server) => (server.address() as AddressInfo).port)
  await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))))
  return [http!, smtp!]
}

/**
 * Start the website the sample links and tracking pixels lead to. Its address is visible in the
 * activity of a Persona, so it keeps the same port whenever that is free.
 */
async function startSampleSite(): Promise<Server> {
  const site = createServer((request, response) => {
    if (request.url?.endsWith('.svg')) {
      response.setHeader('Content-Type', 'image/svg+xml').end('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')
    } else {
      response.setHeader('Content-Type', 'text/html').end('<h1>ok</h1>')
    }
  })
  try {
    site.listen(18080, '127.0.0.1')
    await once(site, 'listening')
  } catch {
    site.listen(0, '127.0.0.1')
    await once(site, 'listening')
  }
  return site
}

/**
 * Create the owner with the key printed at startup and return the API as that user.
 */
async function signUpOwner(url: string, setupKey: string, password: string): Promise<ApiCall> {
  const call = createApiCall(url)
  const { authorization } = (await call('POST', 'setup/authorize', { setupKey })) as { authorization: string }
  await call('POST', 'setup', { bootstrapSecret: authorization, ...OWNER, password })
  const { token } = (await call('POST', 'login', { email: OWNER.email, password })) as { token: string }
  return createApiCall(url, token)
}

/**
 * Install and turn on the version of SpamAssassin that the catalog lists first, as an Owner would
 * from Administration → Spam.
 */
async function installSpamEngine(call: ApiCall): Promise<void> {
  /**
   * Read the current state of the engine.
   */
  async function readEngine(): Promise<SpamEngineState> {
    const engines = (await call('GET', 'spam/engines')) as SpamEngineState[]
    const engine = engines.find(({ id }) => id === 'spamassassin')
    if (!engine?.versions[0]) throw new Error('The catalog of Sandpost does not list SpamAssassin')
    return engine
  }
  const { version } = (await readEngine()).versions[0]!
  await call('POST', `spam/engines/spamassassin/versions/${version}`)
  await waitFor('the spam engine to install', 180, async () => {
    const engine = await readEngine()
    const installation = engine.versions.find((candidate) => candidate.version === version)?.installation
    if (installation?.stage === 'failed') throw new Error(`The spam engine was not installed: ${installation.reason}`)
    return (engine.enabled && engine.version === version) || undefined
  })
}

/**
 * The part of an engine's state that its installation needs.
 */
interface SpamEngineState {
  id: string
  enabled: boolean
  version: string | null
  versions: { version: string; installation: { stage: string; reason?: string } | null }[]
}

/**
 * Send a sample message by SMTP, with its links on `siteUrl`.
 */
async function sendMessage(transport: Transporter, message: SampleMessage, siteUrl: string): Promise<void> {
  const html = messageHtml(message, siteUrl)
  await transport.sendMail({
    from: message.from,
    to: message.to,
    subject: message.subject,
    html,
    text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    attachments: message.receipt ? [{ filename: 'receipt.pdf', content: '%PDF-1.4\n%demo\n' }] : []
  })
}

/**
 * Create all sample objects, then send the sample messages.
 */
async function fill(call: ApiCall, transport: Transporter, siteUrl: string): Promise<void> {
  const userIdentifiers = new Map<string, string>()
  for (const user of USERS) {
    const created = await call('POST', 'users', { ...user, password: randomBytes(18).toString('base64url') })
    userIdentifiers.set(user.name, (created as { identifier: string }).identifier)
  }
  const scopeIdentifiers = new Map<string, string>()
  for (const [position, scope] of SCOPES.entries()) {
    const id = randomUUID()
    scopeIdentifiers.set(scope.name, id)
    const parent = scope.parent ? scopeIdentifiers.get(scope.parent) : null
    const { name, description, filter } = scope
    await call('POST', 'scopes', { id, parent, name, description, filter, position, policy_version: 0 })
    for (const user of scope.users) await call('PUT', `scopes/${id}/assignments/${userIdentifiers.get(user)}`)
  }
  for (const folder of SMART_FOLDERS) {
    await call('POST', 'views', { identifier: randomUUID(), owner_identifier: null, ...folder })
  }
  for (const persona of PERSONAS) await call('POST', 'personas', { ...persona, enabled: true })

  for (const message of MESSAGES) {
    await sendMessage(transport, message, siteUrl)
    // Messages received at the same instant would have no certain order in the inbox.
    await sleep(300)
  }
}

/**
 * Start a temporary Sandpost on free ports, apart from any other instance and its data, and fill it.
 * Returns when the Personas have finished reacting to the messages.
 */
export async function startDemoServer(): Promise<DemoServer> {
  const directory = mkdtempSync(join(tmpdir(), 'sandpost-marketing-'))
  const password = randomBytes(18).toString('base64url')
  let site: Server | undefined
  let sandpost: ChildProcess | undefined
  /**
   * Stop both servers and delete the temporary data.
   */
  async function stop(): Promise<void> {
    if (sandpost?.pid && sandpost.exitCode === null && sandpost.signalCode === null) {
      sandpost.kill()
      await once(sandpost, 'exit')
    }
    site?.closeAllConnections()
    site?.close()
    rmSync(directory, { recursive: true, force: true })
  }

  try {
    site = await startSampleSite()
    const siteUrl = `http://127.0.0.1:${(site.address() as AddressInfo).port}`
    const [httpPort, smtpPort] = await findFreePorts()
    const configuration = join(directory, 'config.toml')
    writeFileSync(configuration, '')
    // Without a local catalog Sandpost downloads the engine from its public releases.
    const spamCatalog = process.env.SANDPOST_SPAM_CHECK_CATALOG
    const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith('SANDPOST_') && name !== 'RUST_LOG')
    sandpost = spawn(findExecutable(), {
      cwd: directory,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...Object.fromEntries(inherited),
        SANDPOST_CONFIG: configuration,
        SANDPOST_DATA_DIRECTORY: join(directory, 'data'),
        SANDPOST_HTTP_PORT: String(httpPort),
        SANDPOST_SMTP_PORT: String(smtpPort),
        SANDPOST_IMAP_PORT: '0',
        SANDPOST_PERSONAS_ALLOW_INTERNAL_ADDRESSES: 'true',
        // The user's own spam rules, in their home folder, must not change the pictures.
        SANDPOST_SPAM_CHECK_RULES_DIRECTORY: join(directory, 'rules'),
        SANDPOST_SPAM_CHECK_CATALOG_UPDATES: 'false',
        ...(spamCatalog ? { SANDPOST_SPAM_CHECK_CATALOG: spamCatalog } : {})
      }
    })
    let log = ''
    let failure: Error | undefined
    sandpost.stdout?.on('data', (chunk: Buffer) => (log += chunk.toString()))
    sandpost.stderr?.on('data', (chunk: Buffer) => (log += chunk.toString()))
    sandpost.on('error', (error) => (failure = error))
    sandpost.on('exit', (code) => (failure ??= new Error(`Sandpost stopped with code ${code}:\n${log}`)))

    const setupKey = await waitFor('Sandpost to start', 30, () => {
      if (failure) throw failure
      return log.includes('Ready to receive') ? /Bootstrap secret:\s+(\S+)/.exec(log)?.[1] : undefined
    })
    const url = `http://127.0.0.1:${httpPort}`
    const call = await signUpOwner(url, setupKey, password)
    const transport = createTransport({ host: '127.0.0.1', port: smtpPort, ignoreTLS: true })
    await fill(call, transport, siteUrl)

    const personaMessages = MESSAGES.filter(({ to }) => PERSONAS.some(({ address }) => address === to)).length
    await waitFor('the Personas to finish', 60, () => {
      if (failure) throw failure
      return log.split('persona execution completed').length > personaMessages || undefined
    })
    let spamEngine: Promise<void> | undefined
    return {
      url,
      credentials: { email: OWNER.email, password },
      installSpamEngine: () => (spamEngine ??= installSpamEngine(call)),
      send: (message) => sendMessage(transport, message, siteUrl),
      stop
    }
  } catch (error) {
    await stop()
    throw error
  }
}
