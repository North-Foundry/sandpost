//! Public message link persistence on SQLite.
use crate::SqliteStorage;
use crate::error::StorageResult;
use crate::imap::organization::collect_unreferenced_messages;
use crate::messages::parts::load_recipients;
use crate::records::{invalid_column, parse_identifier};
use async_trait::async_trait;
use sandpost_core::{MessageShare, MessageShareIdentifier, UserIdentifier};
use sandpost_storage::{MessageShareStorage, MessageShareSummary, NewMessageShare, StorageError};
use sqlx::{Row, sqlite::SqliteRow};

/// Columns of a share, qualified for joins.
const SHARE_COLUMNS: &str = "message_shares.identifier,message_shares.token,message_shares.message_identifier,message_shares.owner_identifier,message_shares.created_at";

/**
 * Decode the share columns of a selected row.
 */
fn decode_share(row: &SqliteRow) -> Result<MessageShare, sqlx::Error> {
    let identifier: String = row.try_get("identifier")?;
    let message: String = row.try_get("message_identifier")?;
    let owner: String = row.try_get("owner_identifier")?;
    Ok(MessageShare {
        identifier: parse_identifier(&identifier).map_err(|_| invalid_column("identifier"))?,
        token: row.try_get("token")?,
        message_identifier: parse_identifier(&message)
            .map_err(|_| invalid_column("message_identifier"))?,
        owner_identifier: parse_identifier(&owner)
            .map_err(|_| invalid_column("owner_identifier"))?,
        created_at: row.try_get("created_at")?,
    })
}

#[async_trait]
impl MessageShareStorage for SqliteStorage {
    /**
     * Insert a share unless its owner already shares the message, then read the stored one.
     */
    async fn create_message_share(
        &self,
        share: &NewMessageShare,
    ) -> Result<MessageShare, StorageError> {
        let mut transaction = self
            .write_pool
            .begin_with("BEGIN IMMEDIATE")
            .await
            .storage()?;
        sqlx::query(
            "INSERT INTO message_shares(identifier,token,message_identifier,owner_identifier,created_at) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(message_identifier,owner_identifier) DO NOTHING",
        )
        .bind(MessageShareIdentifier::new().to_string())
        .bind(&share.token)
        .bind(share.message_identifier.to_string())
        .bind(share.owner_identifier.to_string())
        .bind(share.created_at)
        .execute(&mut *transaction)
        .await
        .storage()?;
        let row = sqlx::query(sqlx::AssertSqlSafe(format!(
            "SELECT {SHARE_COLUMNS} FROM message_shares WHERE message_identifier=?1 AND owner_identifier=?2"
        )))
        .bind(share.message_identifier.to_string())
        .bind(share.owner_identifier.to_string())
        .fetch_one(&mut *transaction)
        .await
        .storage()?;
        let stored = decode_share(&row).storage()?;
        transaction.commit().await.storage()?;
        Ok(stored)
    }

    /**
     * List shares with their message facts from one read snapshot.
     */
    async fn list_message_shares(
        &self,
        owner: Option<UserIdentifier>,
    ) -> Result<Vec<MessageShareSummary>, StorageError> {
        let mut transaction = self.read_pool.begin().await.storage()?;
        let rows = sqlx::query(sqlx::AssertSqlSafe(format!(
            "SELECT {SHARE_COLUMNS},users.name AS owner_name,mail.sequence,mail.subject,EXISTS(SELECT 1 FROM user_message_deletions WHERE user_identifier=message_shares.owner_identifier AND mail_sequence=mail.sequence) AS deleted_from_mailbox FROM message_shares JOIN users ON users.identifier=message_shares.owner_identifier JOIN mail ON mail.identifier=message_shares.message_identifier WHERE ?1 IS NULL OR message_shares.owner_identifier=?1 ORDER BY message_shares.created_at DESC,message_shares.identifier"
        )))
        .bind(owner.map(|owner| owner.to_string()))
        .fetch_all(&mut *transaction)
        .await
        .storage()?;
        let sequences = rows
            .iter()
            .map(|row| row.try_get("sequence"))
            .collect::<Result<Vec<i64>, _>>()
            .storage()?;
        let recipients = load_recipients(&mut transaction, &sequences).await?;
        transaction.commit().await.storage()?;
        rows.iter()
            .zip(&sequences)
            .map(|(row, sequence)| {
                Ok(MessageShareSummary {
                    share: decode_share(row)?,
                    owner_name: row.try_get("owner_name")?,
                    subject: row.try_get("subject")?,
                    // Two users may share one message, so its recipients are copied, not taken.
                    from: recipients
                        .get(sequence)
                        .map(|mailboxes| mailboxes.from.clone())
                        .unwrap_or_default(),
                    deleted_from_mailbox: row.try_get("deleted_from_mailbox")?,
                })
            })
            .collect::<Result<Vec<_>, sqlx::Error>>()
            .storage()
    }

    /**
     * Load a share by primary key.
     */
    async fn get_message_share(
        &self,
        identifier: MessageShareIdentifier,
    ) -> Result<Option<MessageShare>, StorageError> {
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "SELECT {SHARE_COLUMNS} FROM message_shares WHERE identifier=?1"
        )))
        .bind(identifier.to_string())
        .fetch_optional(&self.read_pool)
        .await
        .storage()?
        .map(|row| decode_share(&row))
        .transpose()
        .storage()
    }

    /**
     * Load a share by its unique token.
     */
    async fn get_message_share_by_token(
        &self,
        token: &str,
    ) -> Result<Option<MessageShare>, StorageError> {
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "SELECT {SHARE_COLUMNS} FROM message_shares WHERE token=?1"
        )))
        .bind(token)
        .fetch_optional(&self.read_pool)
        .await
        .storage()?
        .map(|row| decode_share(&row))
        .transpose()
        .storage()
    }

    /**
     * Delete a share and collect mail it was the last to retain, atomically.
     */
    async fn delete_message_share(
        &self,
        identifier: MessageShareIdentifier,
    ) -> Result<bool, StorageError> {
        let mut transaction = self
            .write_pool
            .begin_with("BEGIN IMMEDIATE")
            .await
            .storage()?;
        let deleted = sqlx::query("DELETE FROM message_shares WHERE identifier=?1")
            .bind(identifier.to_string())
            .execute(&mut *transaction)
            .await
            .storage()?
            .rows_affected()
            > 0;
        if deleted {
            collect_unreferenced_messages(&mut transaction).await?;
        }
        transaction.commit().await.storage()?;
        Ok(deleted)
    }
}
