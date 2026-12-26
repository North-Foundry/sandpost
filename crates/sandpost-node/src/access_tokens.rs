//! Adapters for the authenticated user's own access tokens for the MCP endpoint.
//!
//! Only creation returns a secret, and inputs never carry one.

use crate::NativeRuntime;
use crate::boundary::{application_error, deserialize, parse_access_token_identifier, serialize};
use napi::{Error, Result, Status};
use napi_derive::napi;
use sandpost_application::{ApplicationError, NewAccessTokenRequest};
use serde_json::Value;

/**
 * Map token failures, naming the missing record instead of the generic message error.
 */
fn access_token_error(error: ApplicationError) -> Error {
    match error {
        ApplicationError::NotFound => Error::new(Status::GenericFailure, "access token not found"),
        error => application_error(error),
    }
}

#[napi]
impl NativeRuntime {
    /**
     * Describe where programs reach the MCP endpoint, or report that it is disabled.
     */
    #[napi]
    pub async fn mcp_server_get(&self) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        serialize(
            self.application
                .authorized(&user)
                .mcp_server()
                .await
                .map_err(access_token_error)?,
        )
    }

    /**
     * List the session user's access tokens, never with their secrets.
     */
    #[napi]
    pub async fn access_tokens_list(&self) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        serialize(
            self.application
                .authorized(&user)
                .list_access_tokens()
                .await
                .map_err(access_token_error)?,
        )
    }

    /**
     * Create an access token; its secret is returned only by this call.
     */
    #[napi]
    pub async fn access_token_create(&self, input: Value) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        let request: NewAccessTokenRequest = deserialize(input, "invalid access token")?;
        serialize(
            self.application
                .authorized(&user)
                .create_access_token(request)
                .await
                .map_err(access_token_error)?,
        )
    }

    /**
     * Delete one of the session user's access tokens, which stops working immediately.
     */
    #[napi]
    pub async fn access_token_delete(&self, identifier: String) -> Result<()> {
        let user = self.ensure_authenticated().await?;
        self.application
            .authorized(&user)
            .delete_access_token(parse_access_token_identifier(&identifier)?)
            .await
            .map_err(access_token_error)
    }
}
