//! Personal access token persistence on SQLite.
use crate::SqliteStorage;
use crate::error::StorageResult;
use crate::records::{invalid_column, parse_identifier};
use async_trait::async_trait;
use sandpost_core::{AccessToken, AccessTokenIdentifier, AccessTokenPermission, UserIdentifier};
use sandpost_storage::{AccessTokenCredential, AccessTokenStorage, NewAccessToken, StorageError};
use sqlx::{Row, sqlite::SqliteRow};

/// Public token columns; the digest is never selected.
const TOKEN_COLUMNS: &str =
    "identifier,owner_identifier,name,permission,created_at,expires_at,last_used_at";
/// Seconds within which a repeated use does not rewrite `last_used_at`.
const LAST_USE_RESOLUTION_SECONDS: i64 = 60;

/**
 * Decode the public columns selected for a token row.
 */
fn decode_token(row: &SqliteRow) -> Result<AccessToken, sqlx::Error> {
    let identifier: String = row.try_get("identifier")?;
    let owner: String = row.try_get("owner_identifier")?;
    let permission: String = row.try_get("permission")?;
    Ok(AccessToken {
        identifier: parse_identifier(&identifier).map_err(|_| invalid_column("identifier"))?,
        owner_identifier: parse_identifier(&owner)
            .map_err(|_| invalid_column("owner_identifier"))?,
        name: row.try_get("name")?,
        permission: AccessTokenPermission::parse(&permission)
            .ok_or_else(|| invalid_column("permission"))?,
        created_at: row.try_get("created_at")?,
        expires_at: row.try_get("expires_at")?,
        last_used_at: row.try_get("last_used_at")?,
    })
}

#[async_trait]
impl AccessTokenStorage for SqliteStorage {
    /**
     * List one user's tokens, newest first, without credential material.
     */
    async fn list_access_tokens(
        &self,
        owner: UserIdentifier,
    ) -> Result<Vec<AccessToken>, StorageError> {
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "SELECT {TOKEN_COLUMNS} FROM access_tokens WHERE owner_identifier=?1 ORDER BY created_at DESC, identifier"
        )))
        .bind(owner.to_string())
        .fetch_all(&self.read_pool)
        .await
        .storage()?
        .iter()
        .map(decode_token)
        .collect::<Result<Vec<_>, _>>()
        .storage()
    }

    /**
     * Insert a token; the schema rejects duplicate digests and unknown owners.
     */
    async fn create_access_token(
        &self,
        token: &NewAccessToken,
    ) -> Result<AccessToken, StorageError> {
        let identifier = AccessTokenIdentifier::new();
        sqlx::query(
            "INSERT INTO access_tokens(identifier,owner_identifier,name,permission,token_hash,verified_password_hash,created_at,expires_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
        )
        .bind(identifier.to_string())
        .bind(token.owner_identifier.to_string())
        .bind(&token.name)
        .bind(token.permission.as_str())
        .bind(&token.token_hash)
        .bind(&token.verified_password_hash)
        .bind(token.created_at)
        .bind(token.expires_at)
        .execute(&self.write_pool)
        .await
        .storage()?;
        Ok(AccessToken {
            identifier,
            owner_identifier: token.owner_identifier,
            name: token.name.clone(),
            permission: token.permission,
            created_at: token.created_at,
            expires_at: token.expires_at,
            last_used_at: None,
        })
    }

    /**
     * Load a token and its password binding by the digest of its secret.
     */
    async fn get_access_token_credential(
        &self,
        token_hash: &str,
    ) -> Result<Option<AccessTokenCredential>, StorageError> {
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "SELECT {TOKEN_COLUMNS},verified_password_hash FROM access_tokens WHERE token_hash=?1"
        )))
        .bind(token_hash)
        .fetch_optional(&self.read_pool)
        .await
        .storage()?
        .map(|row| {
            Ok(AccessTokenCredential {
                access_token: decode_token(&row)?,
                verified_password_hash: row.try_get("verified_password_hash")?,
            })
        })
        .transpose()
        .storage()
    }

    /**
     * Record a use, at most once a minute so that reads do not become a stream of writes.
     */
    async fn record_access_token_use(
        &self,
        identifier: AccessTokenIdentifier,
        used_at: i64,
    ) -> Result<(), StorageError> {
        sqlx::query(
            "UPDATE access_tokens SET last_used_at=?2 WHERE identifier=?1 AND (last_used_at IS NULL OR last_used_at<=?2-?3)",
        )
        .bind(identifier.to_string())
        .bind(used_at)
        .bind(LAST_USE_RESOLUTION_SECONDS)
        .execute(&self.write_pool)
        .await
        .storage()?;
        Ok(())
    }

    /**
     * Delete a token only when it belongs to the given owner.
     */
    async fn delete_access_token(
        &self,
        owner: UserIdentifier,
        identifier: AccessTokenIdentifier,
    ) -> Result<bool, StorageError> {
        Ok(
            sqlx::query("DELETE FROM access_tokens WHERE identifier=?1 AND owner_identifier=?2")
                .bind(identifier.to_string())
                .bind(owner.to_string())
                .execute(&self.write_pool)
                .await
                .storage()?
                .rows_affected()
                > 0,
        )
    }

    /**
     * Delete every token of a user.
     */
    async fn delete_user_access_tokens(&self, owner: UserIdentifier) -> Result<(), StorageError> {
        sqlx::query("DELETE FROM access_tokens WHERE owner_identifier=?1")
            .bind(owner.to_string())
            .execute(&self.write_pool)
            .await
            .storage()?;
        Ok(())
    }
}
