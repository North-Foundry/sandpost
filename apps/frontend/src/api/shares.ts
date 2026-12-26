import type { MessageShare, MessageShareSummary } from './contracts'
import type { WireMessageShare, WireMessageShareSummary } from './wire'

/**
 * Convert a Rust message share.
 */
export function normalizeShare(representation: WireMessageShare): MessageShare {
  return {
    id: representation.id,
    token: representation.token,
    messageId: representation.message_id,
    ownerId: representation.owner_id,
    createdAt: representation.created_at * 1000
  }
}

/**
 * Convert a listed share with its owner and message facts.
 */
export function normalizeShareSummary(representation: WireMessageShareSummary): MessageShareSummary {
  return {
    ...normalizeShare(representation),
    ownerName: representation.owner_name,
    subject: representation.subject,
    from: representation.from.map((mailbox) => mailbox.address),
    deletedFromMailbox: representation.deleted_from_mailbox
  }
}
