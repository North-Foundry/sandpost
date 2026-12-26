# Move to TypeScript 7

**Status:** waiting for the stable release of Vue Language Tools v4. Last checked on 2026-12-26.

## Why we wait

- `vue-tsc` checks the types in `.vue` files and does not start with TypeScript 7. Tested with
  `vue-tsc` 3.4.4 and TypeScript 7.1.2: it needs `typescript/lib/tsc`, which TypeScript 7 no longer has.
- `vue-tsc` will not gain support. Its replacement is `@vue/content-mapper`, a plugin that lets the
  normal `tsc` check `.vue` files. It needs TypeScript 7.1 or later.
- The plugin is still an alpha (`4.0.0-alpha.19`), with no announced date for the stable release.
  Type checking is part of the frontend build, so we do not depend on an alpha there.
- Until then, every workspace stays on TypeScript 6 and `vue-tsc` 3, which still receives fixes.

## When to start

When `@vue/content-mapper` 4.0.0 or later is stable on npm. Check with:

```bash
npm view @vue/content-mapper dist-tags
```

Read the version number, not only the tag: `latest` currently points to an alpha.

## To do

- [ ] Read the v3 to v4 migration notes again: they may have changed since this file was written.
- [ ] Update TypeScript to 7.1 or later in all workspaces together: frontend, website, desktop and
      `vite-plugin-hot-file`.
- [ ] Replace `vue-tsc` with `@vue/content-mapper` in the frontend and the website.
- [ ] Add `contentMappers` to the `tsconfig` files that include `.vue` files, and move any
      `vueCompilerOptions` into its `options`.
- [ ] Replace `vue-tsc -b` in the frontend `build` script and the website `check` script with `tsc`
      and `--runExternalCode`. Confirm that it works with `-b`.
- [ ] Fix the new template errors: v4 always checks templates strictly.
- [ ] Run the checks, tests and builds of all four workspaces.
- [ ] Remove the note about staying on TypeScript 6 from `.agents/docs/project.md`.
- [ ] Delete this file.

## Links

- [Vue Language Tools v4](https://github.com/vuejs/language-tools/pull/6170): progress and migration notes
- [Future of `vue-tsc`](https://github.com/vuejs/language-tools/issues/6167)
