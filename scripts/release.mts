/**
 * Check that a version may become a release, and write the text of that release.
 *
 * `node scripts/release.mts check` reads the version from the manifests and refuses it when they disagree.
 * With `--tag v0.6.0-beta.2` it also refuses a tag that is not that version, that does not follow the last
 * one, or whose notes in `release-notes/<tag>.md` are missing or badly written. In GitHub Actions the version
 * becomes an output of the step. `node scripts/release.mts notes --output <file>` writes the text.
 */
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const REPOSITORY = 'https://github.com/North-Foundry/sandpost'
const MIGRATIONS = 'crates/sandpost-storage-sqlite/migrations'
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta|rc)\.([1-9]\d*))?$/
/**
 * A line of the notes: one change for the people who use Sandpost.
 */
const CHANGE = /^- \S.*[.:]$/
const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Return the output of a Git command in this repository.
 */
function git(...commandArguments: string[]): string {
  return execFileSync('git', commandArguments, { cwd: repositoryRoot, encoding: 'utf8' })
}

/**
 * Return numbers that sort versions as Semantic Versioning does, or nothing for another kind of name.
 */
function precedence(version: string): number[] | undefined {
  const match = VERSION.exec(version)
  if (!match) return undefined
  const [, major, minor, patch, stage, counter] = match
  // A version without a stage is the stable one, which comes after all its prereleases.
  const stageOrder = stage ? ['alpha', 'beta', 'rc'].indexOf(stage) : 3
  return [Number(major), Number(minor), Number(patch), stageOrder, Number(counter ?? 0)]
}

/**
 * Compare two versions: negative when the first comes before.
 */
function compare(first: string, second: string): number {
  const left = precedence(first) ?? []
  const right = precedence(second) ?? []
  const position = left.findIndex((number, index) => number !== right[index])
  return position === -1 ? 0 : left[position]! - right[position]!
}

/**
 * Return the version shared by the Rust workspace and the desktop app.
 */
function readVersion(): string {
  const manifest = readFileSync(join(repositoryRoot, 'Cargo.toml'), 'utf8')
  const version = /^\[workspace\.package\]$[^[]*?^version = "([^"]+)"$/m.exec(manifest)?.[1]
  if (!version || !precedence(version)) throw new Error(`Unsupported release version in Cargo.toml: ${version}`)
  const desktop = JSON.parse(readFileSync(join(repositoryRoot, 'apps/desktop/package.json'), 'utf8')) as {
    version: string
  }
  if (desktop.version !== version) throw new Error(`The desktop version is ${desktop.version}, not ${version}`)
  return version
}

/**
 * Return the versions that already have a tag, oldest first.
 */
function readTaggedVersions(): string[] {
  return git('tag', '--list', 'v*')
    .split('\n')
    .map((tag) => tag.trim().slice(1))
    .filter((version) => precedence(version))
    .sort(compare)
}

/**
 * Return the last tagged version before this one.
 */
function previousVersion(version: string): string | undefined {
  return readTaggedVersions()
    .filter((other) => compare(other, version) < 0)
    .at(-1)
}

/**
 * Return where the notes of a version are written.
 */
function notesPath(version: string): string {
  return `release-notes/v${version}.md`
}

/**
 * Return why the notes of a version cannot be published; without notes, show the commits to write them from.
 */
function findNotesProblems(version: string): string[] {
  const path = notesPath(version)
  const text = existsSync(join(repositoryRoot, path)) ? readFileSync(join(repositoryRoot, path), 'utf8').trim() : ''
  if (!text) {
    const previous = previousVersion(version)
    const commits = git('log', '--reverse', '--format=    %s', previous ? `v${previous}..HEAD` : 'HEAD')
    return [`${path} is missing or empty: write what changed for people, from these commits:\n${commits}`]
  }
  return text
    .split('\n')
    .filter((line) => line.trim() && !CHANGE.test(line))
    .map((line) => `${path}: write one change for each line, as "- Added ….": ${line}`)
}

/**
 * Return why this version cannot be released with a tag.
 */
function findProblems(version: string, tag: string): string[] {
  if (tag !== `v${version}`) return [`The tag is ${tag}, but the manifests say ${version}`]
  const last = readTaggedVersions()
    .filter((other) => other !== version)
    .at(-1)
  const problems = findNotesProblems(version)
  if (last && compare(version, last) < 0) problems.push(`${version} comes before v${last}, which already has a tag`)
  return problems
}

/**
 * Return the whole text of the release: our notes and what every release has to say.
 */
function writeReleaseText(version: string): string {
  const previous = previousVersion(version)
  const changes = previous ? `v${previous}...v${version}` : `v${version}`
  const sections = ['## Changelog', readFileSync(join(repositoryRoot, notesPath(version)), 'utf8').trim()]
  if (previous && git('diff', '--name-only', `v${previous}`, 'HEAD', '--', MIGRATIONS).trim()) {
    sections.push(
      '**Before you update:** this version changes the database. Once it has opened your data, earlier versions of Sandpost can no longer open it, so back it up first if you may need to go back.'
    )
  }
  sections.push(
    'The installers are not signed with a developer certificate or notarized, so macOS and Windows may show a warning when you first open them.',
    `**Full changelog:** [${changes}](${REPOSITORY}/${previous ? 'compare' : 'commits'}/${changes})`
  )
  return `${sections.join('\n\n')}\n`
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { tag: { type: 'string' }, output: { type: 'string' } }
})
const version = readVersion()
if (positionals[0] === 'check') {
  // Without a tag only the manifests are checked: any commit can be built, not every one can be released.
  const problems = values.tag ? findProblems(version, values.tag) : []
  if (problems.length > 0) {
    console.error([`v${version} cannot be released:`, ...problems.map((problem) => `- ${problem}`)].join('\n'))
    process.exit(1)
  }
  if (process.env.GITHUB_OUTPUT) {
    const tagged = readTaggedVersions().includes(version)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `version=${version}\nprerelease=${version.includes('-')}\ntagged=${tagged}\n`
    )
  }
  console.log(values.tag ? `${values.tag} can be released` : version)
} else if (positionals[0] === 'notes' && values.output) {
  writeFileSync(values.output, writeReleaseText(version))
} else {
  throw new Error('Use "check [--tag <tag>]" or "notes --output <file>"')
}
