import { links } from './links.ts'

/**
 * The release the page offers. Change it after a release is published: GitHub's own "latest" address
 * skips pre-releases, so the page has to name one.
 */
export const version = '0.3.0-alpha.5'

/**
 * One file of the release, ready to download.
 */
export interface Download {
  system: string
  processor: string
  format: string
  url: string
}

/**
 * The address of a file attached to the release.
 */
function asset(name: string): string {
  return `${links.repository}/releases/download/v${version}/${name}`
}

export const desktopDownloads: readonly Download[] = [
  { system: 'macOS', processor: 'Apple silicon', format: 'dmg', url: asset(`sandpost-desktop-${version}-macos-arm64.dmg`) },
  { system: 'Windows', processor: 'x64', format: 'exe', url: asset(`sandpost-desktop-${version}-windows-x64-setup.exe`) },
]

export const commandLineDownloads: readonly Download[] = [
  { system: 'macOS', processor: 'Apple silicon', format: 'tar.gz', url: asset(`sandpost-${version}-macos-arm64.tar.gz`) },
  { system: 'Linux', processor: 'x86-64', format: 'tar.gz', url: asset(`sandpost-${version}-linux-x86_64.tar.gz`) },
]

export const containerCommand = `docker pull ghcr.io/north-foundry/sandpost:${version}`
