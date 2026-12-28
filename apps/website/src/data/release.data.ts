import type { Downloads } from './downloads.ts'
import { loadRelease } from './loadRelease.ts'

declare const data: Downloads
export { data }

/**
 * The release that the home page offers, read by VitePress while it builds the page.
 */
export default { load: loadRelease }
