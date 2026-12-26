//! Public message link persistence contract.
use crate::{
    MessageShare, MessageShareIdentifier, MessageShareSummary, NewMessageShare, StorageError,
    UserIdentifier,
};
use async_trait::async_trait;

/// Public links to messages.
///
/// A share retains its physical message exactly like a user who has not deleted it, so user
/// deletion never collects shared mail. Deleting the message or the owner deletes the share.
#[async_trait]
pub trait MessageShareStorage: Send + Sync {
    /**
     * Store a link, or return the unchanged existing one when the owner already shares the message.
     *
     * An unknown message or owner, or a token used by another share, is a constraint violation.
     */
    async fn create_message_share(
        &self,
        share: &NewMessageShare,
    ) -> Result<MessageShare, StorageError>;

    /**
     * List one owner's shares, or every share without an owner, newest first.
     */
    async fn list_message_shares(
        &self,
        owner: Option<UserIdentifier>,
    ) -> Result<Vec<MessageShareSummary>, StorageError>;

    /**
     * Load a share by its identifier.
     */
    async fn get_message_share(
        &self,
        identifier: MessageShareIdentifier,
    ) -> Result<Option<MessageShare>, StorageError>;

    /**
     * Load a share by the token in its link.
     */
    async fn get_message_share_by_token(
        &self,
        token: &str,
    ) -> Result<Option<MessageShare>, StorageError>;

    /**
     * Delete a share and, in the same transaction, collect its message when nothing else retains
     * it. Reports whether the share existed.
     */
    async fn delete_message_share(
        &self,
        identifier: MessageShareIdentifier,
    ) -> Result<bool, StorageError>;
}
