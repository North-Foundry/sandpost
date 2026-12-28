# Remove the prerelease notes

**When:** the first stable version is released.

The documentation says in several places that Sandpost is a prerelease. Then this is no longer true, and the advice around it must change too.

## What to change

- [ ] `pages/docs/index.md`, **Ways to run Sandpost**: remove "Sandpost is a prerelease. Features and settings can change between versions". Keep the advice to make a backup and read the release notes, if it still applies.
- [ ] `pages/docs/install/desktop.md`, **Upgrade**, step 2: remove "Sandpost is a prerelease, so do not skip this step" and rewrite the step.
- [ ] `pages/docs/install/docker.md`: "There is no `latest` tag for prereleases". A stable release publishes `latest`, so say when to use it.
- [ ] `pages/docs/reference/http-api.md`: remove "Sandpost is a prerelease" and say what users can expect of the API between versions.
- [ ] Search the pages again for `prerelease`, `pre-release`, `alpha` and `beta`: this list is from 2026-12-28.

The version in the commands and in the download buttons needs no change: once there is a stable release, the site offers it by itself.
