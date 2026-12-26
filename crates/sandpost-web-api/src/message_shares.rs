//! Public message links: management for signed-in users, and reading for anyone with the link.
use crate::{
    ApplicationState,
    error::{HttpError, map_application_error},
    messages::{attachment_response, raw_message_response},
};
use axum::{
    Json,
    body::Body,
    extract::{Extension, Path, State},
    http::{HeaderName, HeaderValue, Request, StatusCode, header},
    middleware::Next,
    response::Response,
};
use sandpost_application::{
    MessageDetail, MessageShareSummary, MessageSharingDetails, SessionUser,
};
use sandpost_core::{MessageIdentifier, MessageShare, MessageShareIdentifier};

/// Path of the public page of a link, before its token.
const SHARED_PAGE_PREFIX: &str = "/s/";
/// Path of the public API of a link, before its token.
const SHARED_API_PREFIX: &str = "/api/v1/shared/";

/**
 * Keep links out of caches, search engines and the referrers sent to other sites.
 */
pub(super) async fn protect_shared_links(request: Request<Body>, next: Next) -> Response {
    let path = request.uri().path();
    let shared = path.starts_with(SHARED_PAGE_PREFIX) || path.starts_with(SHARED_API_PREFIX);
    let mut response = next.run(request).await;
    if shared {
        for (name, value) in [
            (header::CACHE_CONTROL, "no-store"),
            (header::REFERRER_POLICY, "no-referrer"),
            (
                HeaderName::from_static("x-robots-tag"),
                "noindex, nofollow, noarchive",
            ),
        ] {
            response
                .headers_mut()
                .insert(name, HeaderValue::from_static(value));
        }
    }
    response
}

/**
 * Report whether messages can be shared, and the address links start with.
 */
pub(super) async fn message_sharing(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
) -> Result<Json<MessageSharingDetails>, HttpError> {
    state
        .authorized(&user)
        .message_sharing()
        .await
        .map(Json)
        .map_err(map_application_error)
}

/**
 * List the caller's links, or everyone's for Owners.
 */
pub(super) async fn list_message_shares(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
) -> Result<Json<Vec<MessageShareSummary>>, HttpError> {
    state
        .authorized(&user)
        .list_message_shares()
        .await
        .map(Json)
        .map_err(map_application_error)
}

/**
 * Share a message, returning the caller's existing link when there is one.
 */
pub(super) async fn share_message(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Path(identifier): Path<MessageIdentifier>,
) -> Result<Json<MessageShare>, HttpError> {
    state
        .authorized(&user)
        .share_message(identifier)
        .await
        .map(Json)
        .map_err(map_application_error)
}

/**
 * Revoke a link.
 */
pub(super) async fn revoke_message_share(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Path(identifier): Path<MessageShareIdentifier>,
) -> Result<StatusCode, HttpError> {
    state
        .authorized(&user)
        .revoke_message_share(identifier)
        .await
        .map(|()| StatusCode::NO_CONTENT)
        .map_err(map_application_error)
}

/**
 * Return a shared message to anyone with its link.
 */
pub(super) async fn shared_message(
    State(state): State<ApplicationState>,
    Path(token): Path<String>,
) -> Result<Json<MessageDetail>, HttpError> {
    state
        .shared_message(&token)
        .await
        .map(Json)
        .map_err(map_application_error)
}

/**
 * Download the original MIME of a shared message.
 */
pub(super) async fn shared_raw_message(
    State(state): State<ApplicationState>,
    Path(token): Path<String>,
) -> Result<Response, HttpError> {
    state
        .shared_raw_message(&token)
        .await
        .map(raw_message_response)
        .map_err(map_application_error)
}

/**
 * Download one attachment of a shared message.
 */
pub(super) async fn shared_attachment(
    State(state): State<ApplicationState>,
    Path((token, index)): Path<(String, usize)>,
) -> Result<Response, HttpError> {
    state
        .shared_attachment(&token, index)
        .await
        .map(attachment_response)
        .map_err(map_application_error)
}
