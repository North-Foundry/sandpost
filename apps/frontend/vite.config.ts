import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import hotFile from '@sandpost/vite-plugin-hot-file'
import { defineConfig, loadEnv } from 'vite'
import { liveLibrary } from './liveLibrary.js'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig(({ mode }) => {
  /*
   * The folder of a `web-ui` checkout to follow while developing, set in `.env.local`.
   */
  const library = loadEnv(mode, root, 'SANDPOST_').SANDPOST_UI_LIBRARY

  return {
    plugins: [
      library ? liveLibrary({
        source: path.resolve(root, library, 'src'),
        mirror: path.join(root, '.library'),
      }) : undefined,
      vue(),
      tailwindcss(),
      hotFile(),
    ],
    resolve: {
      alias: {
        '@': new URL('./src', import.meta.url).pathname
      }
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': 'http://127.0.0.1:8025'
      },
    },
  }
})
