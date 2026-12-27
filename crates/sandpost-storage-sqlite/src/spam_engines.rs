//! Spam engine configuration persistence on SQLite.
use crate::SqliteStorage;
use crate::error::StorageResult;
use async_trait::async_trait;
use sandpost_storage::{SpamEngineConfiguration, SpamEngineStorage, StorageError};
use sqlx::Row;

#[async_trait]
impl SpamEngineStorage for SqliteStorage {
    /**
     * Read every configured engine.
     */
    async fn list_spam_engines(&self) -> Result<Vec<SpamEngineConfiguration>, StorageError> {
        sqlx::query(
            "SELECT identifier,enabled,default_rules,release FROM spam_engines ORDER BY identifier",
        )
        .fetch_all(&self.read_pool)
        .await
        .storage()?
        .iter()
        .map(|row| {
            Ok(SpamEngineConfiguration {
                identifier: row.try_get("identifier")?,
                enabled: row.try_get("enabled")?,
                default_rules: row.try_get("default_rules")?,
                release: row.try_get("release")?,
            })
        })
        .collect::<Result<Vec<_>, sqlx::Error>>()
        .storage()
    }

    /**
     * Upsert one engine in a single statement.
     */
    async fn save_spam_engine(
        &self,
        configuration: &SpamEngineConfiguration,
    ) -> Result<(), StorageError> {
        sqlx::query(
            "INSERT INTO spam_engines(identifier,enabled,default_rules,release) VALUES (?1,?2,?3,?4) ON CONFLICT(identifier) DO UPDATE SET enabled=excluded.enabled,default_rules=excluded.default_rules,release=excluded.release",
        )
        .bind(&configuration.identifier)
        .bind(configuration.enabled)
        .bind(configuration.default_rules)
        .bind(&configuration.release)
        .execute(&self.write_pool)
        .await
        .storage()?;
        Ok(())
    }
}
