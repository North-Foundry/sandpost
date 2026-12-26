//! Personal access token storage capability.
use crate::{
    AccessToken, AccessTokenCredential, AccessTokenIdentifier, NewAccessToken, StorageError,
    UserIdentifier,
};
use async_trait::async_trait;

/// User-owned credentials for programs, removed together with their owner.
#[async_trait]
pub trait AccessTokenStorage: Send + Sync {
    /**
     * List one user's tokens, newest first, without credential material.
     */
    async fn list_access_tokens(
        &self,
        owner: UserIdentifier,
    ) -> Result<Vec<AccessToken>, StorageError>;

    /**
     * Store a token; its digest must be unique and its owner must exist.
     */
    async fn create_access_token(
        &self,
        token: &NewAccessToken,
    ) -> Result<AccessToken, StorageError>;

    /**
     * Load a token by the digest of its secret, including expired ones.
     */
    async fn get_access_token_credential(
        &self,
        token_hash: &str,
    ) -> Result<Option<AccessTokenCredential>, StorageError>;

    /**
     * Record a successful use. Backends may skip writes within a minute of the recorded one, the
     * recorded time never decreases, and unknown tokens are ignored.
     */
    async fn record_access_token_use(
        &self,
        identifier: AccessTokenIdentifier,
        used_at: i64,
    ) -> Result<(), StorageError>;

    /**
     * Delete one of the owner's tokens, reporting whether it existed for that owner.
     */
    async fn delete_access_token(
        &self,
        owner: UserIdentifier,
        identifier: AccessTokenIdentifier,
    ) -> Result<bool, StorageError>;

    /**
     * Delete every token of a user.
     */
    async fn delete_user_access_tokens(&self, owner: UserIdentifier) -> Result<(), StorageError>;
}
