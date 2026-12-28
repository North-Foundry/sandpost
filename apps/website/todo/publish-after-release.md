# Publish the site after each release

**When:** after the review of the documentation.

The site reads the latest release from GitHub while it is built, and it is built and published by hand. Until someone does it, the buttons and the commands keep the version of the last build.

- [ ] Add a workflow that builds and publishes the site to Cloudflare after each release.
- [ ] The owner of the repository adds the Cloudflare token to the GitHub secrets.
- [ ] Update `.agents/docs/project.md`, which describes the manual steps.
