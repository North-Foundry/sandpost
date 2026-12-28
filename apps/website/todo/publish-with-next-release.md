# Publish these pages with the next release

**When:** the first release after 0.6.0-beta.3 is published.

The pages already use the name **Setup key** and the API field `setupKey`. Version 0.6.0-beta.3 still prints `Bootstrap secret:` and accepts only `bootstrapSecret` in `POST /api/v1/setup`, so the pages do not match it.

The keyboard shortcuts in `guides/views-and-search.md` also need that release: in 0.6.0-beta.3 most of them stop after a click inside an email, and both <kbd>⌘</kbd> and <kbd>Ctrl</kbd> work on every system.

- [ ] Publish the site only after that release, or put the old name back in `quick-start.md`, `first-run.md`, `operations/troubleshooting.md` and `reference/http-api.md`.
