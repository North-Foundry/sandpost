# Document the command line on Windows

**When:** a release includes the command-line program for Windows.

Its build is turned off in `.github/workflows/build-cli.yml`. The Windows tests of the last CI runs passed on 2026-12-28, but the release build was not tried.

- [ ] Turn the build on again, with its archive in `.github/workflows/release.yml`.
- [ ] After that release, add Windows to `pages/docs/index.md`, **Ways to run Sandpost**.
- [ ] Update `pages/docs/install/binary.md`, which says that there is no file for Windows.
