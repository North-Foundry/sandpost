import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, watch, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

const LIBRARY = '@north-foundry/web-ui'

/**
 * List every file below a folder, relative to it, without the hidden ones that macOS leaves around.
 */
function filesIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => !path.basename(file).startsWith('.') && statSync(path.join(folder, file)).isFile())
}

/**
 * Copy a file unless its copy is already the same, so nothing reloads without a change.
 */
function copyChanged(from: string, to: string): void {
  const content = readFileSync(from)
  if (existsSync(to) && readFileSync(to).equals(content)) return
  mkdirSync(path.dirname(to), { recursive: true })
  writeFileSync(to, content)
}

/**
 * Serve the shared UI library from its sources during development, so a change there shows at once.
 *
 * `source` is the `src` folder of a checkout. It is mirrored into `mirror`, inside the app, where
 * its imports find the app's own packages. Builds and tests use the installed package, unless `builds`
 * is set.
 */
export function liveLibrary(options: { source: string, mirror: string, builds?: boolean }): Plugin {
  const { source, mirror, builds = false } = options

  /**
   * Bring the whole mirror up to date and drop what no longer exists.
   */
  function synchronize(): void {
    const files = new Set(filesIn(source))
    for (const file of files) copyChanged(path.join(source, file), path.join(mirror, file))
    for (const file of filesIn(mirror)) if (!files.has(file)) rmSync(path.join(mirror, file))
  }

  return {
    name: 'sandpost:live-library',
    apply: builds ? undefined : 'serve',
    enforce: 'pre',

    /**
     * Fill the mirror and point the library's public paths at it.
     */
    config() {
      mkdirSync(mirror, { recursive: true })
      synchronize()
      return {
        resolve: {
          alias: [
            { find: new RegExp(`^${LIBRARY}/themes$`), replacement: path.join(mirror, 'themes/index.ts') },
            { find: new RegExp(`^${LIBRARY}/(utils|i18n)$`), replacement: path.join(mirror, 'lib/$1.ts') },
            { find: new RegExp(`^${LIBRARY}/themes/(.+\\.css)$`), replacement: path.join(mirror, 'styles/bundles/$1') },
            { find: new RegExp(`^${LIBRARY}/(accents/.+\\.css)$`), replacement: path.join(mirror, 'styles/$1') },
            { find: new RegExp(`^${LIBRARY}/([^/]+\\.css)$`), replacement: path.join(mirror, 'styles/$1') },
            { find: new RegExp(`^${LIBRARY}/(north-arrow|dither-underlay)$`), replacement: path.join(mirror, 'brand/$1/index.ts') },
            { find: new RegExp(`^${LIBRARY}/([^/.]+)$`), replacement: path.join(mirror, 'components/$1/index.ts') }
          ]
        }
      }
    },

    /**
     * Follow the checkout for as long as the server runs. Editors write a file in several steps, so
     * changes are gathered for a moment.
     */
    configureServer(server) {
      let pending: ReturnType<typeof setTimeout> | undefined
      const watcher = watch(source, { recursive: true }, () => {
        clearTimeout(pending)
        pending = setTimeout(() => {
          try {
            synchronize()
          }
          catch (error) {
            server.config.logger.warn(`The UI library could not be read; its next change retries. ${String(error)}`)
          }
        }, 60)
      })
      server.httpServer?.once('close', () => {
        clearTimeout(pending)
        watcher.close()
      })
      server.config.logger.info(`  UI library live from ${source}`)
    }
  }
}
