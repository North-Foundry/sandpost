import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chooseRelease, describeRelease, type Release } from '../src/data/downloads.ts'

/**
 * A published release with every file the page offers.
 */
function release(version: string, day: number, changes: Partial<Release> = {}): Release {
  const names = [
    `sandpost-desktop-${version}-macos-arm64.dmg`,
    `sandpost-desktop-${version}-windows-x64-setup.exe`,
    `sandpost-${version}-macos-arm64.tar.gz`,
    `sandpost-${version}-linux-x86_64.tar.gz`,
  ]
  return {
    tag_name: `v${version}`,
    draft: false,
    prerelease: version.includes('-'),
    published_at: new Date(Date.UTC(2026, 0, day)).toISOString(),
    assets: names.map((name) => ({ name, browser_download_url: `https://example.com/${name}` })),
    ...changes,
  }
}

/**
 * Before the first stable release the page offers the newest pre-release, whatever order GitHub gives.
 */
test('the newest pre-release is offered while there is no stable one', () => {
  const releases = [release('0.5.0-alpha.1', 1), release('0.6.0-beta.2', 3), release('0.6.0-beta.1', 2)]
  assert.equal(chooseRelease(releases).tag_name, 'v0.6.0-beta.2')
})

/**
 * A stable release wins over a newer pre-release, and a draft is never offered.
 */
test('a stable release wins and drafts do not count', () => {
  const draft = release('1.2.0', 9, { draft: true, published_at: null })
  assert.equal(chooseRelease([draft, release('1.1.0-beta.1', 5), release('1.0.0', 4)]).tag_name, 'v1.0.0')
  assert.throws(() => chooseRelease([draft]), /no published release/)
})

/**
 * Buttons, container and stage all follow the chosen release.
 */
test('every download names the version of the release', () => {
  const downloads = describeRelease(release('0.6.0-beta.2', 1))
  assert.equal(downloads.stage, 'beta')
  assert.equal(downloads.containerCommand, 'docker pull ghcr.io/north-foundry/sandpost:0.6.0-beta.2')
  for (const { url } of [...downloads.desktop, ...downloads.commandLine]) assert.match(url, /0\.6\.0-beta\.2/)
  assert.equal(describeRelease(release('1.0.0', 1)).stage, '')
})

/**
 * A renamed or missing file stops the build instead of leaving a button that leads nowhere.
 */
test('a missing file is an error', () => {
  assert.throws(() => describeRelease(release('0.6.0', 1, { assets: [] })), /has no file/)
})
