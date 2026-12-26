import { spawnSync } from 'node:child_process'
import path from 'node:path'
import electron from 'vite-plugin-electron/simple'
import { defineConfig, mergeConfig } from 'vite'
import frontend from '../frontend/vite.config.ts'
import nativeAddon from './vite-plugins/native-addon.ts'

const desktopRoot = import.meta.dirname
const frontendRoot = path.resolve(desktopRoot, '../frontend')

/*
 * Smoke tests take a free port and leave alone the server the developer may already have running.
 */
const smoke = process.env.SANDPOST_DESKTOP_ELECTRON_SMOKE === '1'

/**
 * Name the commit being built for the About panel; empty outside a Git checkout.
 */
function currentCommit(): string {
  const result = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: desktopRoot, encoding: 'utf8' })
  return result.status === 0 ? result.stdout.trim() : ''
}

/**
 * The shared frontend's configuration, with Electron's main process and preload built beside it.
 */
export default defineConfig((environment) => {
  const shared = frontend(environment)

  return mergeConfig({
    ...shared,
    plugins: smoke
      ? shared.plugins?.filter((plugin) => !(plugin && 'name' in plugin && plugin.name === 'vite-plugin-hot-file'))
      : shared.plugins,
  }, {
    root: frontendRoot,
    // The plugin would otherwise make asset paths relative, which breaks the app's own routes.
    base: '/',
    cacheDir: path.join(desktopRoot, 'node_modules/.vite'),
    server: {
      port: smoke ? 0 : 1420,
    },
    plugins: [
      nativeAddon({ release: environment.mode === 'production' }),
      electron({
        main: {
          entry: {
            main: path.join(desktopRoot, 'src/main/main.ts'),
            // Runs in a process of its own on macOS, without Electron.
            server: path.join(desktopRoot, 'src/server/server.ts'),
          },
          /**
           * Start Electron, or restart it after a change, without the plugin's default `--no-sandbox`.
           */
          async onstart({ startup }) {
            const origin = new URL(process.env.VITE_DEV_SERVER_URL)
            origin.hostname = '127.0.0.1'
            await startup(['.'], {
              cwd: desktopRoot,
              env: { ...process.env, SANDPOST_DESKTOP_DEV_URL: origin.href },
            })
          },
          vite: {
            root: desktopRoot,
            define: { __SANDPOST_COMMIT__: JSON.stringify(currentCommit()) },
            build: { minify: false, sourcemap: true },
          },
        },
        preload: {
          input: path.join(desktopRoot, 'src/preload/preload.ts'),
          vite: {
            root: desktopRoot,
            build: {
              minify: false,
              // A sandboxed preload must be CommonJS.
              rolldownOptions: { output: { entryFileNames: 'preload.cjs' } },
            },
          },
        },
      }),
    ],
  })
})
