import { spawn } from 'node:child_process'
import path from 'node:path'
import type { Plugin } from 'vite'

/**
 * Options of the native addon plugin.
 */
interface NativeAddonOptions {
  /**
   * Compile the optimized addon that goes into the packaged app.
   */
  release: boolean
}

/**
 * Compile the Rust addon Electron loads: before the development server starts, and after the
 * frontend is written in a build, because the addon embeds those files.
 */
export default function nativeAddon(options: NativeAddonOptions): Plugin {
  return {
    name: 'sandpost-native-addon',
    async configureServer() {
      await compile(false)
    },
    writeBundle: {
      sequential: true,
      order: 'post',
      async handler() {
        await compile(options.release)
      },
    },
  }
}

/**
 * Run the build script and fail when it does.
 */
function compile(release: boolean): Promise<void> {
  const script = path.resolve(import.meta.dirname, '../scripts/build-native.mts')
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', script, ...(release ? ['--release'] : [])], {
      cwd: path.resolve(import.meta.dirname, '..'),
      stdio: 'inherit',
    })
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`The native addon build exited ${code ?? signal}`))
    })
  })
}
