/**
 * Choose which release of `sandpost-spam-engine` this version of Sandpost offers.
 *
 * Takes the catalog of the latest release, or of the one given, checks that every archive it lists
 * belongs to one release and downloads with the declared size and SHA-256, writes the catalog unchanged
 * to `crates/sandpost-spam-check/catalog.json`, then runs that crate's tests unless `--no-tests` is given.
 * Run with `yarn spam-engines:update` or `yarn spam-engines:update v0.1.0`; release builds run it first.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const RELEASES = 'https://github.com/North-Foundry/sandpost-spam-engine/releases'
const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const destination = join(repositoryRoot, 'crates/sandpost-spam-check/catalog.json')

/**
 * The fields of the published catalog that this script checks.
 */
interface Catalog {
  format: number
  engines: {
    name: string
    releases: {
      version: string
      revision: number
      archives: { platform: string; url: string; sha256: string; size: number }[]
    }[]
  }[]
}

/**
 * Download an address, failing on any unsuccessful response.
 */
async function download(url: string): Promise<Buffer> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

/**
 * Return where the catalog of the requested release is, or of the latest one, drafts and pre-releases
 * excluded.
 */
function catalogAddress(tag: string | undefined): string {
  if (tag === undefined) return `${RELEASES}/latest/download/catalog.json`
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error(`${tag} is not a version such as v0.1.0`)
  return `${RELEASES}/download/${tag}/catalog.json`
}

/**
 * Return the only release that the archives of the catalog belong to.
 */
function releaseOf(catalog: Catalog): string {
  const urls = catalog.engines.flatMap(({ releases }) => releases.flatMap(({ archives }) => archives.map(({ url }) => new URL(url).href)))
  const tag = urls[0]?.match(/\/releases\/download\/(v\d+\.\d+\.\d+)\//)?.[1]
  if (!tag) throw new Error('The catalog lists no archive of a release')
  const foreign = urls.find((url) => !url.startsWith(`${RELEASES}/download/${tag}/`))
  if (foreign) throw new Error(`${foreign} does not belong to ${tag}`)
  return tag
}

/**
 * Check every archive of the catalog and return one line for each.
 */
async function checkArchives(catalog: Catalog): Promise<string[]> {
  const archives = catalog.engines.flatMap((engine) => engine.releases.flatMap((release) =>
    release.archives.map((archive) => ({ ...archive, label: `${engine.name} ${release.version}-${release.revision}` }))))
  return Promise.all(archives.map(async ({ label, platform, url, sha256, size }) => {
    const content = await download(url)
    if (content.length !== size || createHash('sha256').update(content).digest('hex') !== sha256) {
      throw new Error(`${url} is not the archive that the catalog describes`)
    }
    return `  ${label} for ${platform}, ${(size / 1e6).toFixed(1)} MB`
  }))
}

/**
 * Download, check, write and test the catalog.
 */
async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { 'no-tests': { type: 'boolean' } } })
  const content = await download(catalogAddress(positionals[0]))
  const catalog = JSON.parse(content.toString()) as Catalog
  const tag = releaseOf(catalog)
  if (positionals[0] && positionals[0] !== tag) throw new Error(`The catalog belongs to ${tag}`)
  const lines = await checkArchives(catalog)
  writeFileSync(destination, content)
  console.log([`Sandpost now offers the engines of ${tag}:`, ...lines].join('\n'))
  if (values['no-tests']) return
  const tests = spawnSync('cargo', ['test', '--locked', '-q', '-p', 'sandpost-spam-check'], { cwd: repositoryRoot, stdio: 'inherit' })
  if (tests.status !== 0) throw new Error('sandpost-spam-check tests failed: this version of Sandpost cannot use the catalog')
}

await main()
