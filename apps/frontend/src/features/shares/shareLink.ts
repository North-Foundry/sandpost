import type { MessageSharing } from '@/api/contracts'

/**
 * What the revocation dialog says about the link it asks about.
 */
export interface RevocableShare {
  id: string,
  subject: string,
  deletedFromMailbox: boolean
}

/**
 * Hosts that only the computer itself can open.
 */
const LOCAL_HOST = /^(?:localhost|.+\.localhost|127(?:\.\d{1,3}){3}|\[::1\])$/

/**
 * Build the address of a shared message: under the configured public address, otherwise under the one
 * the browser has open, because the server does not know which address reaches it.
 */
export function shareLink(sharing: MessageSharing, token: string, origin = window.location.origin): string {
  return `${sharing.publicUrl ?? origin}/s/${token}`
}

/**
 * Report whether a link opens only on this computer.
 */
export function isLocalLink(link: string): boolean {
  return LOCAL_HOST.test(new URL(link).hostname)
}
