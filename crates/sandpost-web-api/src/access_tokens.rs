//! The caller's personal access tokens for the MCP endpoint.
//!
//! The creation response is the only one that carries a secret, and it is marked `no-store` so
//! neither the browser nor an intermediary caches it.
use crate::{
    ApplicationState,
    error::{HttpError, map_application_error},
};
use axum::{
    Json,
    extract::{Extension, Path, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};
use sandpost_application::{McpServerDetails, NewAccessTokenRequest, SessionUser};
use sandpost_core::{AccessToken, AccessTokenIdentifier};

/**
 * Return where programs reach the MCP endpoint.
 */
pub(super) async fn mcp_server(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
) -> Result<Json<McpServerDetails>, HttpError> {
    state
        .authorized(&user)
        .mcp_server()
        .await
        .map(Json)
        .map_err(map_application_error)
}

/**
 * List the caller's tokens without their secrets.
 */
pub(super) async fn list_access_tokens(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
) -> Result<Json<Vec<AccessToken>>, HttpError> {
    state
        .authorized(&user)
        .list_access_tokens()
        .await
        .map(Json)
        .map_err(map_application_error)
}

/**
 * Create a token and return its secret once.
 */
pub(super) async fn create_access_token(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Json(request): Json<NewAccessTokenRequest>,
) -> Result<Response, HttpError> {
    let issued = state
        .authorized(&user)
        .create_access_token(request)
        .await
        .map_err(map_application_error)?;
    Ok((
        StatusCode::CREATED,
        [(header::CACHE_CONTROL, "no-store")],
        Json(issued),
    )
        .into_response())
}

/**
 * Delete one of the caller's tokens.
 */
pub(super) async fn delete_access_token(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Path(identifier): Path<AccessTokenIdentifier>,
) -> Result<StatusCode, HttpError> {
    state
        .authorized(&user)
        .delete_access_token(identifier)
        .await
        .map(|()| StatusCode::NO_CONTENT)
        .map_err(map_application_error)
}
