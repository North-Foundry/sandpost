//! Public links to messages: anyone holding a link reads one message without an account.
//!
//! A link works while its owner may read the message through their mail access, scopes and personal
//! filter. Deleting the message from the owner's mail does not matter, because the link retains it;
//! losing access deletes the link for good, so it does not come back with the access. Access is
//! checked after every change that can take it away and again whenever a link is opened. Visitors
//! cannot tell unknown, revoked and dropped links apart.
use crate::credentials::current_unix_seconds;
use crate::instance::random_bytes;
use crate::management::is_owner;
use crate::{
    Application, ApplicationChange, ApplicationError, AuthorizedApplication, MessageDetail,
    authorization, message_detail,
};
use sandpost_core::{
    Message, MessageIdentifier, MessageShare, MessageShareIdentifier, UserIdentifier,
};
use sandpost_storage::{MessageShareSummary, NewMessageShare};
use serde::Serialize;

/// Random bytes in a link's token, written as twice as many hexadecimal digits.
const TOKEN_BYTES: usize = 20;

/// Whether this runtime shares messages, and the address its links start with.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct MessageSharingDetails {
    pub enabled: bool,
    /// Configured public address; without one, browsers use the address they opened.
    pub public_url: Option<String>,
}

/**
 * Generate an unguessable token that needs no escaping in a URL.
 */
fn random_token() -> Result<String, ApplicationError> {
    Ok(random_bytes::<TOKEN_BYTES>()?
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

impl Application {
    /**
     * Publish whether the runtime shares messages, or stop sharing with the default.
     */
    pub fn set_message_sharing(&self, details: MessageSharingDetails) {
        if let Ok(mut current) = self.message_sharing.write() {
            *current = details;
        }
    }

    /**
     * Return the published sharing details.
     */
    fn message_sharing(&self) -> MessageSharingDetails {
        self.message_sharing
            .read()
            .map(|details| details.clone())
            .unwrap_or_default()
    }

    /**
     * Load the message behind a link, deleting the link when its owner lost access to the message.
     */
    async fn open_share(&self, token: &str) -> Result<Message, ApplicationError> {
        if !self.message_sharing().enabled || token.len() != TOKEN_BYTES * 2 {
            return Err(ApplicationError::NotFound);
        }
        let share = self
            .storage
            .get_message_share_by_token(token)
            .await?
            .ok_or(ApplicationError::NotFound)?;
        let message = self
            .storage
            .get_message(share.message_identifier)
            .await?
            .ok_or(ApplicationError::NotFound)?;
        match authorization::may_read(&self.storage, share.owner_identifier, &message.facts).await {
            Ok(true) => Ok(message),
            Ok(false) => {
                self.drop_share(&share).await?;
                Err(ApplicationError::NotFound)
            }
            // The owner was deleted meanwhile, and the link with them.
            Err(ApplicationError::Forbidden) => Err(ApplicationError::NotFound),
            // A definition that cannot be evaluated is not the visitor's mistake.
            Err(ApplicationError::InvalidInput(message)) => {
                Err(ApplicationError::Unavailable(message))
            }
            Err(error) => Err(error),
        }
    }

    /**
     * Delete a link whose owner may no longer read its message.
     */
    async fn drop_share(&self, share: &MessageShare) -> Result<(), ApplicationError> {
        if self.storage.delete_message_share(share.identifier).await? {
            tracing::info!(share = %share.identifier, "message share dropped after its owner lost access");
            self.notify_change(ApplicationChange::Mail);
        }
        Ok(())
    }

    /**
     * Read a shared message by its link's token, without an account.
     */
    pub async fn shared_message(&self, token: &str) -> Result<MessageDetail, ApplicationError> {
        message_detail(self.open_share(token).await?).await
    }

    /**
     * Read the original MIME of a shared message.
     */
    pub async fn shared_raw_message(&self, token: &str) -> Result<Vec<u8>, ApplicationError> {
        Ok(self.open_share(token).await?.raw_message)
    }

    /**
     * Decode one attachment of a shared message.
     */
    pub async fn shared_attachment(
        &self,
        token: &str,
        index: usize,
    ) -> Result<Vec<u8>, ApplicationError> {
        let message = self.open_share(token).await?;
        tokio::task::spawn_blocking(move || {
            sandpost_mime::attachment_bytes(&message.raw_message, index)
                .map_err(|_| ApplicationError::NotFound)
        })
        .await?
    }

    /**
     * Delete the links, of one owner or of everyone, whose owner may no longer read the message.
     *
     * Call it after an access change has been stored. That change stands even when this fails,
     * because opening a link repeats the check.
     */
    pub(crate) async fn drop_unauthorized_shares(&self, owner: Option<UserIdentifier>) {
        if let Err(error) = self.try_drop_unauthorized_shares(owner).await {
            tracing::error!(%error, "message shares could not be checked after an access change");
        }
    }

    /**
     * Check every selected link against its owner's current access.
     */
    async fn try_drop_unauthorized_shares(
        &self,
        owner: Option<UserIdentifier>,
    ) -> Result<(), ApplicationError> {
        for MessageShareSummary { share, .. } in self.storage.list_message_shares(owner).await? {
            let Some((facts, _)) = self
                .storage
                .get_message_metadata(share.message_identifier)
                .await?
            else {
                continue;
            };
            if !authorization::may_read(&self.storage, share.owner_identifier, &facts).await? {
                self.drop_share(&share).await?;
            }
        }
        Ok(())
    }
}

impl AuthorizedApplication {
    /**
     * Describe whether messages can be shared, and the address links start with.
     */
    pub async fn message_sharing(&self) -> Result<MessageSharingDetails, ApplicationError> {
        self.account().await?;
        Ok(self.application.message_sharing())
    }

    /**
     * Share a message the caller can read, returning the existing link when there is one.
     *
     * Viewers cannot share.
     */
    pub async fn share_message(
        &self,
        message: MessageIdentifier,
    ) -> Result<MessageShare, ApplicationError> {
        self.require_mail_mutation().await?;
        if !self.application.message_sharing().enabled || !self.is_message_visible(message).await? {
            return Err(ApplicationError::NotFound);
        }
        let share = self
            .application
            .storage
            .create_message_share(&NewMessageShare {
                token: random_token()?,
                message_identifier: message,
                owner_identifier: self.user_identifier,
                created_at: current_unix_seconds(),
            })
            .await?;
        tracing::info!(share = %share.identifier, "message shared");
        Ok(share)
    }

    /**
     * List the caller's links; Owners see everyone's.
     */
    pub async fn list_message_shares(&self) -> Result<Vec<MessageShareSummary>, ApplicationError> {
        let account = self.account().await?;
        let owner = (!is_owner(account.global_role)).then_some(self.user_identifier);
        Ok(self.application.storage.list_message_shares(owner).await?)
    }

    /**
     * Revoke one of the caller's links, or anyone's as an Owner.
     *
     * The link stops working at once, and a message nothing else retains is deleted with it.
     */
    pub async fn revoke_message_share(
        &self,
        identifier: MessageShareIdentifier,
    ) -> Result<(), ApplicationError> {
        let account = self.account().await?;
        let storage = &self.application.storage;
        let share = storage
            .get_message_share(identifier)
            .await?
            .filter(|share| {
                share.owner_identifier == self.user_identifier || is_owner(account.global_role)
            })
            .ok_or(ApplicationError::NotFound)?;
        if !storage.delete_message_share(share.identifier).await? {
            return Err(ApplicationError::NotFound);
        }
        tracing::info!(share = %share.identifier, "message share revoked");
        self.notify(ApplicationChange::Mail);
        Ok(())
    }
}

#[cfg(test)]
mod tests;
