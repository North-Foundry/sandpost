//! Spam engine configuration storage capability.
use crate::{SpamEngineConfiguration, StorageError};
use async_trait::async_trait;

/// Instance-wide spam engine choices. Packages and results are not storage.
#[async_trait]
pub trait SpamEngineStorage: Send + Sync {
    /**
     * List the engines that were ever configured, ordered by identifier.
     */
    async fn list_spam_engines(&self) -> Result<Vec<SpamEngineConfiguration>, StorageError>;

    /**
     * Create or replace the whole configuration of one engine.
     */
    async fn save_spam_engine(
        &self,
        configuration: &SpamEngineConfiguration,
    ) -> Result<(), StorageError>;
}
