import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createTransport } from 'nodemailer'
import { repositoryRoot } from './files.ts'
import { MESSAGES, messageHtml, OWNER, PERSONAS, SCOPES, SMART_FOLDERS, USERS } from './sampleData.ts'

/**
 * A running Sandpost filled with the sample data. Stopping it deletes everything it stored.
 */
export interface DemoServer {
  url: string
  credentials: { email: string; password: string }
  stop: () => Promise<void>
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
async function waitFor<Value>(description: string, seconds: number, read: () => Value | undefined): Promise<Value> {
  for (const deadline = Date.now() + seconds * 1000; Date.now() < deadline; await sleep(100)) {
    const value = read()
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
 * Create the owner and all sample objects, then send the sample messages.
 */
async function fill(url: string, smtpPort: number, siteUrl: string, setupKey: string, password: string): Promise<void> {
  let token: string | undefined
  /**
   * Call the HTTP API and return the decoded response, or fail with its body.
   */
  async function call(method: string, path: string, body?: unknown): Promise<unknown> {
    const response = await fetch(`${url}/api/v1/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
    const text = await response.text()
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`)
    return text ? JSON.parse(text) : undefined
  }

  const { authorization } = (await call('POST', 'setup/authorize', { setupKey })) as { authorization: string }
  await call('POST', 'setup', { bootstrapSecret: authorization, ...OWNER, password })
  token = ((await call('POST', 'login', { email: OWNER.email, password })) as { token: string }).token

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

  const transport = createTransport({ host: '127.0.0.1', port: smtpPort, ignoreTLS: true })
  for (const message of MESSAGES) {
    const html = messageHtml(message, siteUrl)
    await transport.sendMail({
      from: message.from,
      to: message.to,
      subject: message.subject,
      html,
      text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      attachments: message.receipt ? [{ filename: 'receipt.pdf', content: '%PDF-1.4\n%demo\n' }] : []
    })
    // Messages received at the same instant would have no certain order in the inbox.
    await sleep(300)
  }
  transport.close()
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
        SANDPOST_PERSONAS_ALLOW_INTERNAL_ADDRESSES: 'true'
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
    await fill(url, smtpPort, siteUrl, setupKey, password)

    const personaMessages = MESSAGES.filter(({ to }) => PERSONAS.some(({ address }) => address === to)).length
    await waitFor('the Personas to finish', 60, () => {
      if (failure) throw failure
      return log.split('persona execution completed').length > personaMessages || undefined
    })
    return { url, credentials: { email: OWNER.email, password }, stop }
  } catch (error) {
    await stop()
    throw error
  }
}
