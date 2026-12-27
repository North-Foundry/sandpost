/**
 * The external addresses the page links to. Downloads point at the list of releases rather than at
 * one version, so the page stays right when a release is published.
 */
export const links = {
  repository: 'https://github.com/North-Foundry/sandpost',
  releases: 'https://github.com/North-Foundry/sandpost/releases',
  license: 'https://github.com/North-Foundry/sandpost/blob/main/LICENSE',
  northFoundry: 'https://northfoundry.eu',
} as const
