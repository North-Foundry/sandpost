import { spawn } from 'node:child_process'
import { renameSync, writeFileSync } from 'node:fs'
import { access, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const viteBinary = path.join(path.dirname(require.resolve('vite/package.json')), 'bin/vite.js')
const packagedIndex = process.argv.indexOf('--packaged')
const packagedExecutable = packagedIndex < 0 ? undefined : process.argv[packagedIndex + 1]
const development = process.argv.includes('--dev')
if (development && packagedExecutable) throw new Error('Choose either --dev or --packaged')
if (packagedIndex >= 0 && (!packagedExecutable || !path.isAbsolute(packagedExecutable))) {
  throw new Error('--packaged requires an absolute Electron executable path')
}

/**
 * Run a build command from the desktop workspace and fail when it does.
 */
function run(executable: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd: desktopRoot, stdio: 'inherit' })
    child.once('error', reject)
    child.once('exit', (code, signal) => code === 0 ? resolve() : reject(new Error(`${args.join(' ')} exited ${code ?? signal}`)))
  })
}

/**
 * Run the smoke test in Electron, handing it the bootstrap secret it prints, for a minute at most.
 */
function runElectron(executable: string, args: string[], environment: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd: desktopRoot, env: environment, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    let settled = false
    let timedOut = false
    let secretCaptured = false
    let forcedStop: NodeJS.Timeout | undefined
    /**
     * Keep and show the output, and leave the bootstrap secret in the user data folder once, whole.
     */
    const append = (chunk: Buffer): void => {
      const text = chunk.toString()
      output += text
      process.stdout.write(text)
      if (!secretCaptured) {
        const match = /Bootstrap secret:\s*\r?\n([A-Z0-9-]{20,})/.exec(output)
        if (match) {
          secretCaptured = true
          const secretFile = path.join(userDataDirectory, 'bootstrap-secret')
          writeFileSync(`${secretFile}.partial`, match[1])
          renameSync(`${secretFile}.partial`, secretFile)
        }
      }
    }
    child.stdout.on('data', append)
    child.stderr.on('data', append)
    const timeout = setTimeout(() => {
      if (settled) return
      timedOut = true
      child.kill('SIGTERM')
      forcedStop = setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL') }, 10000)
    }, 60000)
    child.once('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      clearTimeout(forcedStop)
      reject(error)
    })
    child.once('exit', (code, signal) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      clearTimeout(forcedStop)
      if (timedOut) return reject(new Error(`Electron smoke timed out. Output:\n${output}`))
      if (code === 0 && (output.includes('PASS: Electron SMTP/native IPC/Vue smoke') || output.includes('PASS: Electron SMTP/native IPC/Vue inline email inspector smoke'))) resolve()
      else reject(new Error(`Electron smoke exited ${code ?? signal}. Output:\n${output}`))
    })
  })
}

/**
 * Require both logs beside each other, telling what happened without the setup key or the password.
 */
async function checkLogs(directory: string): Promise<void> {
  const files = (await readdir(directory, { recursive: true })).filter((name) => name.endsWith('.log'))
  const texts = await Promise.all(files.map((name) => readFile(path.join(directory, name), 'utf8')))
  const secret = await readFile(path.join(userDataDirectory, 'bootstrap-secret'), 'utf8').catch(() => undefined)
  for (const [source, expected] of [['runtime', ['runtime ready', 'runtime stopped']], ['app', ['app starting', 'runtime connected', 'window opened', '[ipc] call', 'app stopped']]] as const) {
    const text = texts.filter((_text, index) => new RegExp(`^\\d{4}.\\d\\d.\\d\\d.\\d\\d-${source}\\.log$`).test(files[index])).join('')
    for (const entry of expected) if (!text.includes(entry)) throw new Error(`The ${source} log misses "${entry}":\n${text}`)
  }
  if (secret && texts.some((text) => text.includes(secret))) throw new Error('A log contains the setup key')
  if (files.length === 0) throw new Error('No logs were written')
}

if (packagedExecutable) {
  const executableStat = await stat(packagedExecutable).catch(() => null)
  if (!executableStat?.isFile()) throw new Error(`Packaged executable not found: ${packagedExecutable}`)
} else if (!development && !process.argv.includes('--skip-build')) {
  await run(process.execPath, [viteBinary, 'build', '--mode', 'development'])
}

const nativeAddon = path.join(desktopRoot, 'native', `${process.platform}-${process.arch}`, 'sandpost.node')
if (!packagedExecutable && !development) await access(nativeAddon)
const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'sandpost-electron-smoke-'))
const dataDirectory = path.join(temporaryRoot, 'data')
const userDataDirectory = path.join(temporaryRoot, 'user-data')
const environment: NodeJS.ProcessEnv = {
  ...process.env,
  SANDPOST_DESKTOP_ELECTRON_SMOKE: '1',
  SANDPOST_DESKTOP_PREVIEW_SMOKE: process.argv.includes('--preview') ? '1' : '0',
  SANDPOST_DATA_DIRECTORY: dataDirectory,
  SANDPOST_SPAM_CHECK_CATALOG_UPDATES: 'false',
  // Release builds stop at `info`: read every entry, to find a secret in any of them.
  SANDPOST_LOG_FILE_LEVEL: 'debug',
  SANDPOST_DATABASE_PATH: path.join(dataDirectory, 'sandpost.sqlite3'),
  SANDPOST_DESKTOP_SMOKE_DATA_DIR: userDataDirectory,
  SANDPOST_HTTP_BIND_ADDRESS: '127.0.0.1',
  SANDPOST_HTTP_PORT: '0',
  SANDPOST_SMTP_BIND_ADDRESS: '127.0.0.1',
  SANDPOST_SMTP_PORT: '0',
  SANDPOST_IMAP_ENABLED: 'true',
  SANDPOST_IMAP_BIND_ADDRESS: '127.0.0.1',
  SANDPOST_IMAP_PORT: '0',
}
delete environment.SANDPOST_DESKTOP_DEV_URL
delete environment.SANDPOST_SMTP_ENDPOINT
delete environment.SANDPOST_SMTP_ENDPOINTS
delete environment.SANDPOST_HTTP_LISTEN
delete environment.SANDPOST_SMTP_LISTEN
delete environment.SANDPOST_IMAP_LISTEN
delete environment.SANDPOST_MAX_SCOPE_DEPTH
delete environment.SANDPOST_IMAP_TLS
delete environment.SANDPOST_IMAP_TLS_MODE
delete environment.SANDPOST_IMAP_TLS_CERTIFICATE
delete environment.SANDPOST_IMAP_TLS_PRIVATE_KEY
delete environment.SANDPOST_IMAP_HOST
delete environment.SANDPOST_IMAP_MAX_CONNECTIONS
try {
  await mkdir(dataDirectory, { recursive: true })
  await mkdir(userDataDirectory, { recursive: true })
  // DevTools reopen on the panel used last. Start from one other than Elements, whose settings do not exist until it opens.
  await writeFile(path.join(userDataDirectory, 'Preferences'), JSON.stringify({ electron: { devtools: { preferences: { 'panel-selected-tab': '"timeline"' } } } }))
  await runElectron(development ? process.execPath : packagedExecutable ?? require('electron') as string,
    development ? [viteBinary] : packagedExecutable ? [] : ['.'], environment)
  await checkLogs(path.join(dataDirectory, 'logs'))
} finally {
  await rm(temporaryRoot, { recursive: true, force: true })
}
