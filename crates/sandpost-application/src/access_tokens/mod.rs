//! Personal access tokens: user-owned credentials for programs that use the MCP endpoint.
//!
//! A token acts as its owner and is bounded twice: by the owner's current role and mail access,
//! which are reread for every operation, and by the token's own permission. The secret exists in
//! clear text only in the response that issues it; storage receives its SHA-256 digest, which is
//! enough because the secret carries 256 random bits. Tokens never authenticate the HTTP API and
//! session tokens never authenticate the MCP endpoint.
use crate::credentials::current_unix_seconds;
use crate::instance::{random_secret, session_user, token_fingerprint};
use crate::{
    Application, ApplicationError, AuthorizedApplication, InstanceError, SessionUser,
    authorization, validated_name,
};
use sandpost_core::{AccessToken, AccessTokenIdentifier, AccessTokenPermission, GlobalRole};
use sandpost_storage::NewAccessToken;
use serde::{Deserialize, Serialize};

/// Most access tokens one user may own.
pub const MAXIMUM_ACCESS_TOKENS_PER_USER: usize = 25;
/// Longest lifetime of a token that expires.
const MAXIMUM_EXPIRY_DAYS: u32 = 3650;
/// Longest secret that is looked up; issued ones are shorter.
const MAXIMUM_SECRET_LENGTH: usize = 128;

/// Owner input for a new access token; the secret is always generated.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewAccessTokenRequest {
    pub name: String,
    #[serde(default)]
    pub permission: AccessTokenPermission,
    /// Days until the token stops working; it does not expire when omitted.
    #[serde(default)]
    pub expires_in_days: Option<u32>,
}

/// A newly created token: the only representation that ever carries the secret.
///
/// Intentionally lacks Debug so the secret is never formatted into logs.
#[derive(Serialize)]
pub struct IssuedAccessToken {
    pub access_token: AccessToken,
    pub secret: String,
}

/// Where programs reach the MCP endpoint.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct McpServerDetails {
    pub enabled: bool,
    /// Address for programs on this computer, or the public one when it is configured.
    pub url: Option<String>,
    /// Whether `url` is the configured public address, which holds wherever the reader is.
    pub public: bool,
}

/// The identity and limits of a verified token.
#[derive(Clone)]
pub struct AccessTokenPrincipal {
    pub user: SessionUser,
    pub token_identifier: AccessTokenIdentifier,
    /// What the token may do now: its own permission, narrowed to reading for Viewers.
    pub permission: AccessTokenPermission,
}

impl Application {
    /**
     * Publish where the runtime serves the MCP endpoint, or withdraw it with the default.
     */
    pub fn set_mcp_server(&self, details: McpServerDetails) {
        if let Ok(mut current) = self.mcp_server.write() {
            *current = details;
        }
    }

    /**
     * Verify a token secret against current storage: it must exist, be unexpired, and be bound to
     * its owner's current password.
     *
     * Every refusal is the same authentication error, so callers cannot tell them apart.
     */
    pub async fn authenticate_access_token(
        &self,
        secret: &str,
    ) -> Result<AccessTokenPrincipal, InstanceError> {
        if !self.instance.status()?.initialized {
            return Err(InstanceError::SetupRequired);
        }
        if secret.is_empty() || secret.len() > MAXIMUM_SECRET_LENGTH {
            return Err(InstanceError::Authentication);
        }
        let credential = self
            .storage
            .get_access_token_credential(&token_fingerprint(secret))
            .await?
            .ok_or(InstanceError::Authentication)?;
        let token = credential.access_token;
        let now = current_unix_seconds();
        if token.expires_at.is_some_and(|expires_at| expires_at <= now) {
            return Err(InstanceError::Authentication);
        }
        let user = self
            .storage
            .get_user(token.owner_identifier)
            .await?
            .filter(|user| user.password_hash == credential.verified_password_hash)
            .ok_or(InstanceError::Authentication)?;
        self.storage
            .record_access_token_use(token.identifier, now)
            .await?;
        Ok(AccessTokenPrincipal {
            permission: if user.global_role == GlobalRole::Viewer {
                AccessTokenPermission::Read
            } else {
                token.permission
            },
            token_identifier: token.identifier,
            user: session_user(user),
        })
    }
}

impl AuthorizedApplication {
    /**
     * Describe where programs reach the MCP endpoint, or that it is disabled.
     */
    pub async fn mcp_server(&self) -> Result<McpServerDetails, ApplicationError> {
        self.account().await?;
        Ok(self
            .application
            .mcp_server
            .read()
            .map(|details| details.clone())
            .unwrap_or_default())
    }

    /**
     * List the caller's own access tokens without their secrets.
     */
    pub async fn list_access_tokens(&self) -> Result<Vec<AccessToken>, ApplicationError> {
        self.account().await?;
        Ok(self
            .application
            .storage
            .list_access_tokens(self.user_identifier)
            .await?)
    }

    /**
     * Create an access token whose generated secret is returned only in this response.
     *
     * Every role may create tokens that read; Viewers cannot create tokens that organize.
     */
    pub async fn create_access_token(
        &self,
        request: NewAccessTokenRequest,
    ) -> Result<IssuedAccessToken, ApplicationError> {
        let account = self.account().await?;
        authorization::require_action(
            request.permission == AccessTokenPermission::Read
                || account.global_role != GlobalRole::Viewer,
        )?;
        let name = validated_name(&request.name)?;
        if request
            .expires_in_days
            .is_some_and(|days| !(1..=MAXIMUM_EXPIRY_DAYS).contains(&days))
        {
            return Err(ApplicationError::InvalidInput(format!(
                "expiry must be between 1 and {MAXIMUM_EXPIRY_DAYS} days"
            )));
        }
        let storage = &self.application.storage;
        if storage
            .list_access_tokens(self.user_identifier)
            .await?
            .len()
            >= MAXIMUM_ACCESS_TOKENS_PER_USER
        {
            return Err(ApplicationError::InvalidInput(format!(
                "a user can have at most {MAXIMUM_ACCESS_TOKENS_PER_USER} access tokens"
            )));
        }
        let secret = random_secret("SANDPOST")?;
        let created_at = current_unix_seconds();
        let access_token = storage
            .create_access_token(&NewAccessToken {
                owner_identifier: self.user_identifier,
                name,
                permission: request.permission,
                token_hash: token_fingerprint(&secret),
                verified_password_hash: account.password_hash,
                created_at,
                expires_at: request
                    .expires_in_days
                    .map(|days| created_at + i64::from(days) * 86_400),
            })
            .await?;
        tracing::info!(token = %access_token.identifier, "access token created");
        Ok(IssuedAccessToken {
            access_token,
            secret,
        })
    }

    /**
     * Delete one of the caller's access tokens; it stops working immediately.
     */
    pub async fn delete_access_token(
        &self,
        identifier: AccessTokenIdentifier,
    ) -> Result<(), ApplicationError> {
        self.account().await?;
        if !self
            .application
            .storage
            .delete_access_token(self.user_identifier, identifier)
            .await?
        {
            return Err(ApplicationError::NotFound);
        }
        tracing::info!(token = %identifier, "access token deleted");
        Ok(())
    }
}

#[cfg(test)]
mod tests;
