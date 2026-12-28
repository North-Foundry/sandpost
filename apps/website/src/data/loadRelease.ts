import { chooseRelease, describeRelease, type Downloads, type Release } from './downloads.ts'

const RELEASES = 'https://api.github.com/repos/North-Foundry/sandpost/releases?per_page=50'

/**
 * Ask GitHub for the release to offer. It runs while the site is built, so visitors never contact GitHub
 * and every build offers what is published at that moment. Without an answer the build fails, rather than
 * offer an old version.
 */
export async function loadRelease(): Promise<Downloads> {
  const token = process.env['GITHUB_TOKEN']
  const response = await fetch(RELEASES, {
    headers: { accept: 'application/vnd.github+json', ...(token && { authorization: `Bearer ${token}` }) },
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error(`GitHub did not list the releases of Sandpost: ${response.status}.`)
  return describeRelease(chooseRelease(await response.json() as Release[]))
}
