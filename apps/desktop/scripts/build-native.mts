import { spawnSync } from 'node:child_process'
import { copyFile, mkdir, rename } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repositoryRoot = path.resolve(desktopRoot, '../..')
const release = process.argv.includes('--release')
if (process.env.CARGO_BUILD_TARGET) throw new Error('Build native addons on the target host; CARGO_BUILD_TARGET is not supported by this host-copy script')
const metadataResult = spawnSync('cargo', ['metadata', '--no-deps', '--format-version=1'], { cwd: repositoryRoot, encoding: 'utf8' })
if (metadataResult.status !== 0) throw new Error(metadataResult.stderr || 'cargo metadata failed')
/**
 * The part of `cargo metadata` this script reads.
 */
interface CargoMetadata {
  target_directory: string
  packages: { name: string; targets: { name: string; crate_types: string[] }[] }[]
}

const metadata = JSON.parse(metadataResult.stdout) as CargoMetadata
const addonPackage = metadata.packages.find((item) => item.name === 'sandpost-node')
const cdylib = addonPackage?.targets.find((target) => target.crate_types.includes('cdylib'))
if (!cdylib) throw new Error('Cargo package sandpost-node with a cdylib target was not found')

// The addon embeds the names of the icons the interface can draw.
const icons = spawnSync(process.execPath, [path.join(repositoryRoot, 'apps/frontend/scripts/generate-folder-icons.ts')], { stdio: 'inherit' })
if (icons.status !== 0) process.exit(icons.status ?? 1)

const args = ['build', '-p', 'sandpost-node', '--locked']
if (release) args.push('--release')
const build = spawnSync('cargo', args, { cwd: repositoryRoot, stdio: 'inherit' })
if (build.status !== 0) process.exit(build.status ?? 1)

const extension = process.platform === 'darwin' ? 'dylib' : process.platform === 'win32' ? 'dll' : 'so'
const prefix = process.platform === 'win32' ? '' : 'lib'
const profile = release ? 'release' : 'debug'
const source = path.join(metadata.target_directory, profile, `${prefix}${cdylib.name}.${extension}`)
const destinationDirectory = path.join(desktopRoot, 'native', `${process.platform}-${process.arch}`)
await mkdir(destinationDirectory, { recursive: true })
// Replace the inode so macOS does not retain the previous binary's code-signature cache.
const temporaryDestination = path.join(destinationDirectory, `sandpost-${process.pid}.node`)
await copyFile(source, temporaryDestination)
await rename(temporaryDestination, path.join(destinationDirectory, 'sandpost.node'))
console.log(`Prepared ${process.platform}-${process.arch} native addon (${profile})`)
