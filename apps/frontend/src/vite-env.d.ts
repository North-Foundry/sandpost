/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SANDPOST_MODE?: 'http' | 'mock'
}

/*
 * Lets editors and tools that read only TypeScript resolve components. `vue-tsc` reads their real types.
 */
declare module '*.vue' {
  import type { DefineComponent } from 'vue'

  const component: DefineComponent
  export default component
}
