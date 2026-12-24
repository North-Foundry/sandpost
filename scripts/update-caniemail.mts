/**
 * Refresh the embedded caniemail.com support data used by the HTML compatibility check.
 *
 * Downloads the published database, validates the parts the Rust crate relies on, writes it
 * unchanged to `crates/sandpost-html-check/data/caniemail.json`, then runs that crate's tests,
 * which also verify that every detector slug still exists. Run with `node scripts/update-caniemail.mts`.
 */
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SOURCE_URL = 'https://www.caniemail.com/api/data.json'
const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const destination = join(repositoryRoot, 'crates/sandpost-html-check/data/caniemail.json')

/**
 * The fields of the published database that the check reads.
 */
interface PublishedDatabase {
  api_version?: unknown
  last_update_date?: unknown
  nicenames?: { family?: unknown; platform?: unknown }
  data?: unknown
}

/**
 * Throw when the published database no longer has the shape the Rust crate deserializes.
 */
function validate(database: PublishedDatabase): void {
  if (typeof database.api_version !== 'string' || !database.api_version.startsWith('1.')) {
    throw new Error(`Unsupported caniemail api_version: ${String(database.api_version)}`)
  }
  if (typeof database.last_update_date !== 'string') throw new Error('Missing last_update_date')
  if (typeof database.nicenames?.family !== 'object' || typeof database.nicenames?.platform !== 'object') {
    throw new Error('Missing family or platform display names')
  }
  if (!Array.isArray(database.data) || database.data.length === 0) throw new Error('Missing feature data')
  for (const feature of database.data as Record<string, unknown>[]) {
    for (const field of ['slug', 'title', 'url', 'category']) {
      if (typeof feature[field] !== 'string') throw new Error(`Feature without ${field}: ${JSON.stringify(feature).slice(0, 120)}`)
    }
    if (typeof feature.stats !== 'object' || feature.stats === null || Array.isArray(feature.stats)) {
      throw new Error(`Feature ${String(feature.slug)} has no stats object`)
    }
  }
}

/**
 * Download, validate, write and test the new snapshot.
 */
async function main(): Promise<void> {
  const response = await fetch(SOURCE_URL)
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`)
  const text = await response.text()
  const database = JSON.parse(text) as PublishedDatabase
  validate(database)
  writeFileSync(destination, text)
  console.log(`Wrote ${(database.data as unknown[]).length} features updated ${String(database.last_update_date)} to ${destination}`)
  const tests = spawnSync('cargo', ['test', '--locked', '-p', 'sandpost-html-check'], { cwd: repositoryRoot, stdio: 'inherit' })
  if (tests.status !== 0) {
    throw new Error('sandpost-html-check tests failed; review the detector slugs against the new data before committing')
  }
}

await main()
