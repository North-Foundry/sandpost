//! Installation and configuration of spam engines.
//!
//! Only Owners may use these routes; the application service enforces it.
use crate::{
    ApplicationState,
    error::{HttpError, map_application_error},
};
use axum::{
    Json,
    extract::{Extension, Path, State},
    http::StatusCode,
};
use sandpost_application::{
    SessionUser, SpamEngineDetails, SpamEngineRequest, SpamEngineRulesValidation,
};

/**
 * List the engines, their versions and their state.
 */
pub(super) async fn list_spam_engines(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
) -> Result<Json<Vec<SpamEngineDetails>>, HttpError> {
    Ok(Json(
        state
            .authorized(&user)
            .list_spam_engines()
            .await
            .map_err(map_application_error)?,
    ))
}

/**
 * Turn an engine on or off and choose its version and its rules.
 */
pub(super) async fn update_spam_engine(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Path(identifier): Path<String>,
    Json(request): Json<SpamEngineRequest>,
) -> Result<Json<SpamEngineDetails>, HttpError> {
    Ok(Json(
        state
            .authorized(&user)
            .update_spam_engine(&identifier, request)
            .await
            .map_err(map_application_error)?,
    ))
}

/**
 * Start downloading a version of an engine; its progress is in the list.
 */
pub(super) async fn install_spam_engine(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Path((identifier, version)): Path<(String, String)>,
) -> Result<(StatusCode, Json<SpamEngineDetails>), HttpError> {
    let engine = state
        .authorized(&user)
        .install_spam_engine(&identifier, &version)
        .await
        .map_err(map_application_error)?;
    Ok((StatusCode::ACCEPTED, Json(engine)))
}

/**
 * Delete every version of an engine, keeping the user's rules.
 */
pub(super) async fn remove_spam_engine(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Path(identifier): Path<String>,
) -> Result<Json<SpamEngineDetails>, HttpError> {
    Ok(Json(
        state
            .authorized(&user)
            .remove_spam_engine(&identifier)
            .await
            .map_err(map_application_error)?,
    ))
}

/**
 * Delete one version of an engine, keeping the others and the user's rules.
 */
pub(super) async fn remove_spam_engine_version(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Path((identifier, version)): Path<(String, String)>,
) -> Result<Json<SpamEngineDetails>, HttpError> {
    Ok(Json(
        state
            .authorized(&user)
            .remove_spam_engine_version(&identifier, &version)
            .await
            .map_err(map_application_error)?,
    ))
}

/**
 * Check the rules a downloaded version would use now.
 */
pub(super) async fn validate_spam_engine_rules(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Path((identifier, version)): Path<(String, String)>,
) -> Result<Json<SpamEngineRulesValidation>, HttpError> {
    Ok(Json(
        state
            .authorized(&user)
            .validate_spam_engine_rules(&identifier, &version)
            .await
            .map_err(map_application_error)?,
    ))
}
