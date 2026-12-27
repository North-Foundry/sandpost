//! Adapters for spam engines, which the application lets only Owners manage.

use crate::NativeRuntime;
use crate::boundary::{application_error, deserialize, serialize};
use napi::{Error, Result, Status};
use napi_derive::napi;
use sandpost_application::{ApplicationError, SpamEngineRequest};
use serde_json::Value;

/**
 * Map failures, naming the missing engine instead of a missing message.
 */
fn spam_engine_error(error: ApplicationError) -> Error {
    match error {
        ApplicationError::NotFound => Error::new(Status::GenericFailure, "item not found"),
        error => application_error(error),
    }
}

#[napi]
impl NativeRuntime {
    /**
     * List the engines, their versions and their state.
     */
    #[napi]
    pub async fn spam_engines_list(&self) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        serialize(
            self.application
                .authorized(&user)
                .list_spam_engines()
                .await
                .map_err(spam_engine_error)?,
        )
    }

    /**
     * Turn an engine on or off and choose its version and its rules.
     */
    #[napi]
    pub async fn spam_engine_update(&self, identifier: String, input: Value) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        let request: SpamEngineRequest = deserialize(input, "invalid spam engine settings")?;
        serialize(
            self.application
                .authorized(&user)
                .update_spam_engine(&identifier, request)
                .await
                .map_err(spam_engine_error)?,
        )
    }

    /**
     * Start downloading a version of an engine; its progress is in the list.
     */
    #[napi]
    pub async fn spam_engine_install(&self, identifier: String, version: String) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        serialize(
            self.application
                .authorized(&user)
                .install_spam_engine(&identifier, &version)
                .await
                .map_err(spam_engine_error)?,
        )
    }

    /**
     * Delete every version of an engine, keeping the user's rules.
     */
    #[napi]
    pub async fn spam_engine_remove(&self, identifier: String) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        serialize(
            self.application
                .authorized(&user)
                .remove_spam_engine(&identifier)
                .await
                .map_err(spam_engine_error)?,
        )
    }

    /**
     * Delete one version of an engine, keeping the others and the user's rules.
     */
    #[napi]
    pub async fn spam_engine_remove_version(
        &self,
        identifier: String,
        version: String,
    ) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        serialize(
            self.application
                .authorized(&user)
                .remove_spam_engine_version(&identifier, &version)
                .await
                .map_err(spam_engine_error)?,
        )
    }

    /**
     * Check the rules a downloaded version would use now.
     */
    #[napi]
    pub async fn spam_engine_validate_rules(
        &self,
        identifier: String,
        version: String,
    ) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        serialize(
            self.application
                .authorized(&user)
                .validate_spam_engine_rules(&identifier, &version)
                .await
                .map_err(spam_engine_error)?,
        )
    }
}
