import fs from 'node:fs'
import path from 'node:path'

const types: Record<string, string> = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2',
}

/**
 * Find the file a renderer path names inside the frontend, with the SPA fallback, never outside it.
 */
export function resolveAsset(root: string, pathname: string): string | null {
  let decoded: string
  try { decoded = decodeURIComponent(pathname).replaceAll('\\', '/') } catch { return null }
  if (decoded.split('/').includes('..') || decoded.includes('\0')) return null
  let base: string
  try { base = fs.realpathSync(root) } catch { return null }
  const requested = path.resolve(base, `.${decoded.startsWith('/') ? decoded : `/${decoded}`}`)
  if (!requested.startsWith(`${base}${path.sep}`) && requested !== base) return null
  try {
    const realRequested = fs.realpathSync(requested)
    if (!realRequested.startsWith(`${base}${path.sep}`) && realRequested !== base) return null
    if (fs.statSync(realRequested).isFile()) return realRequested
  } catch {}
  if (path.extname(requested)) return null
  return path.join(base, 'index.html')
}

/**
 * Name the media type of a frontend file from its extension.
 */
export function contentType(file: string): string {
  return types[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
}

/**
 * Ignore developer URLs in packaged releases; allow only an unpackaged loopback Vite origin.
 */
export function resolveDevelopmentUrl(packaged: boolean, configured: string | undefined): string | undefined {
  if (packaged || !configured) return undefined
  const url = new URL(configured)
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.username || url.password) {
    throw new Error('Desktop development URL must be an HTTP server on 127.0.0.1 with an explicit port')
  }
  return url.href
}

/**
 * Everything the interface may ask of Chromium: writing to the clipboard and announcing new mail.
 */
const grantedPermissions = ['clipboard-sanitized-write', 'notifications']

/**
 * Grant only the permissions the interface needs, and only to the bundled renderer or the configured
 * development origin.
 */
export function isPermissionGranted(
  permission: string, requestingUrl: string | undefined, developmentUrl: string | undefined,
): boolean {
  if (!grantedPermissions.includes(permission) || !requestingUrl) return false
  let url: URL
  try { url = new URL(requestingUrl) } catch { return false }
  if (url.protocol === 'sandpost:') return url.host === 'app'
  return Boolean(developmentUrl && url.origin === new URL(developmentUrl).origin)
}
