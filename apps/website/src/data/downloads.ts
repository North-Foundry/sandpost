/**
 * A release as GitHub's API describes it, reduced to what the page needs.
 */
export interface Release {
  tag_name: string
  draft: boolean
  prerelease: boolean
  published_at: string | null
  assets: readonly { name: string; browser_download_url: string }[]
}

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
 * Everything the page says about the release it offers.
 */
export interface Downloads {
  version: string
  /**
   * How finished the release is, in the words of the page; empty for a stable one.
   */
  stage: string
  desktop: readonly Download[]
  commandLine: readonly Download[]
  containerCommand: string
}

/**
 * Choose the release to offer: the newest stable one or, until there is one, the newest pre-release,
 * which GitHub's own "latest" address skips.
 */
export function chooseRelease(releases: readonly Release[]): Release {
  const published = releases
    .filter(({ draft, published_at }) => !draft && published_at)
    .sort((first, second) => Date.parse(second.published_at!) - Date.parse(first.published_at!))
  const release = published.find(({ prerelease }) => !prerelease) ?? published[0]
  if (!release) throw new Error('GitHub lists no published release of Sandpost.')
  return release
}

/**
 * Describe the downloads of a release. A file that the page offers and the release lacks is an error,
 * so a button never leads nowhere.
 */
export function describeRelease({ tag_name, assets }: Release): Downloads {
  const version = tag_name.replace(/^v/, '')

  /**
   * The address of a file attached to the release.
   */
  function asset(name: string): string {
    const file = assets.find((candidate) => candidate.name === name)
    if (!file) throw new Error(`Release ${tag_name} has no file ${name}.`)
    return file.browser_download_url
  }

  return {
    version,
    stage: /-(alpha|beta)\b/.exec(version)?.[1] ?? '',
    desktop: [
      { system: 'macOS', processor: 'Apple silicon', format: 'dmg', url: asset(`sandpost-desktop-${version}-macos-arm64.dmg`) },
      { system: 'Windows', processor: 'x64', format: 'exe', url: asset(`sandpost-desktop-${version}-windows-x64-setup.exe`) },
    ],
    commandLine: [
      { system: 'macOS', processor: 'Apple silicon', format: 'tar.gz', url: asset(`sandpost-${version}-macos-arm64.tar.gz`) },
      { system: 'Linux', processor: 'x86-64', format: 'tar.gz', url: asset(`sandpost-${version}-linux-x86_64.tar.gz`) },
    ],
    containerCommand: `docker pull ghcr.io/north-foundry/sandpost:${version}`,
  }
}
