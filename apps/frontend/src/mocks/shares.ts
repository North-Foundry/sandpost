import type { MessageDetail, MessageShareSummary, SandpostShareClient, SessionUser } from '@/api/contracts'

/**
 * Keep links in memory. Like the server, a link opens a message its owner deleted.
 */
export function createMockShares(
  activeUser: () => SessionUser | null,
  findMessage: (id: string) => MessageDetail | undefined,
  isDeleted: (id: string) => boolean
): SandpostShareClient {
  const shares = new Map<string, MessageShareSummary>()

  /**
   * Fail as the server does for links and messages that do not exist.
   */
  const missing = () => Object.assign(new Error('item not found'), { status: 404 })

  /**
   * Return the message behind a link.
   */
  const messageOf = (token: string): MessageDetail => {
    const share = [...shares.values()].find((candidate) => candidate.token === token)
    const message = share && findMessage(share.messageId)
    if (!message) throw missing()
    return message
  }

  return {
    /**
     * Offer sharing under the page's own address.
     */
    async server() { return { enabled: true, publicUrl: null } },

    /**
     * List every link, newest first, with its message's current state.
     */
    async list() {
      return [...shares.values()].reverse().map((share) => ({ ...share, deletedFromMailbox: isDeleted(share.messageId) }))
    },

    /**
     * Share a message once and return the same link afterwards.
     */
    async create(messageId) {
      const user = activeUser()
      const message = findMessage(messageId)
      if (!user || !message || isDeleted(messageId)) throw missing()
      const existing = [...shares.values()].find((share) => share.messageId === messageId)
      if (existing) return existing
      const share: MessageShareSummary = {
        id: crypto.randomUUID(), token: crypto.randomUUID().replaceAll('-', ''), messageId, ownerId: user.id, ownerName: user.name,
        createdAt: Date.now(), subject: message.subject, from: [...message.from], deletedFromMailbox: false
      }
      shares.set(share.id, share)
      return share
    },

    /**
     * Forget a link.
     */
    async revoke(id) { if (!shares.delete(id)) throw missing() },

    /**
     * Read a shared message without a session.
     */
    async open(token) { return structuredClone(messageOf(token)) },

    /**
     * Return a minimal original message.
     */
    async openRaw(token) {
      const message = messageOf(token)
      return new TextEncoder().encode(`Subject: ${message.subject}\r\n\r\n${message.text}`)
    },

    /**
     * Return a placeholder for one attachment.
     */
    async openAttachment(token, index) {
      if (!messageOf(token).attachments[index]) throw missing()
      return new TextEncoder().encode('Sandpost')
    }
  }
}
