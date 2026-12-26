//! Personal access token storage types.
use sandpost_core::{AccessToken, AccessTokenPermission, UserIdentifier};

/// A new personal access token.
///
/// Only the digest of the secret crosses the storage boundary. Intentionally lacks Debug so
/// credential material is never logged by accident.
#[derive(Clone, PartialEq, Eq)]
pub struct NewAccessToken {
    pub owner_identifier: UserIdentifier,
    pub name: String,
    pub permission: AccessTokenPermission,
    pub token_hash: String,
    /// The owner's password hash when the token was created; a later change invalidates it.
    pub verified_password_hash: String,
    /// Unix seconds, UTC.
    pub created_at: i64,
    /// Unix seconds, UTC; absent for tokens that do not expire.
    pub expires_at: Option<i64>,
}

/// A token with the password hash it is bound to, read only for authentication.
///
/// Intentionally lacks Debug so the hash is never logged by accident.
#[derive(Clone, PartialEq, Eq)]
pub struct AccessTokenCredential {
    pub access_token: AccessToken,
    pub verified_password_hash: String,
}
