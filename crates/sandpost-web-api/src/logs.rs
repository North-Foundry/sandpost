//! Log files of the computer that runs Sandpost.
//!
//! Only Owners may read them, which the application service enforces; anyone signed in may report an
//! error of their own interface.
use crate::{
    ApplicationState,
    error::{HttpError, map_application_error},
    messages::attachment_response,
};
use axum::{
    Json,
    extract::{Extension, Path, Query, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};
use sandpost_application::{
    InterfaceErrorRequest, LogDate, LogEntriesRequest, LogOverview, LogPage, LogReportPreview,
    LogSource, SessionUser,
};

use serde::Deserialize;

/// The hour a report is about.
#[derive(Deserialize)]
pub(super) struct ReportHour {
    date: LogDate,
    hour: u32,
}

/**
 * List the logs and the crashes that wait to be seen.
 */
pub(super) async fn log_overview(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
) -> Result<Json<LogOverview>, HttpError> {
    Ok(Json(
        state
            .authorized(&user)
            .log_overview()
            .await
            .map_err(map_application_error)?,
    ))
}

/**
 * Read a page of an hour's entries.
 */
pub(super) async fn log_entries(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Query(request): Query<LogEntriesRequest>,
) -> Result<Json<LogPage>, HttpError> {
    Ok(Json(
        state
            .authorized(&user)
            .log_entries(request)
            .await
            .map_err(map_application_error)?,
    ))
}

/**
 * Download an hour's log as it is on disk.
 */
pub(super) async fn log_file(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Path((date, hour, source)): Path<(LogDate, u32, LogSource)>,
) -> Result<Response, HttpError> {
    let bytes = state
        .authorized(&user)
        .log_file(date, hour, source)
        .await
        .map_err(map_application_error)?;
    Ok(attachment_response(bytes))
}

/**
 * Show a report of an hour and the one before, without personal data.
 */
pub(super) async fn log_report(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Query(request): Query<ReportHour>,
) -> Result<Json<LogReportPreview>, HttpError> {
    Ok(Json(
        state
            .authorized(&user)
            .log_report(request.date, request.hour)
            .await
            .map_err(map_application_error)?,
    ))
}

/**
 * Download the same report as a zip archive.
 */
pub(super) async fn log_report_archive(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Query(request): Query<ReportHour>,
) -> Result<Response, HttpError> {
    let archive = state
        .authorized(&user)
        .log_report_archive(request.date, request.hour)
        .await
        .map_err(map_application_error)?;
    Ok((
        [
            (header::CONTENT_TYPE, "application/zip"),
            (
                header::CONTENT_DISPOSITION,
                "attachment; filename=sandpost-report.zip",
            ),
        ],
        archive,
    )
        .into_response())
}

/**
 * Forget the last crash of a source.
 */
pub(super) async fn dismiss_crash(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Path(source): Path<LogSource>,
) -> Result<StatusCode, HttpError> {
    state
        .authorized(&user)
        .dismiss_crash(source)
        .await
        .map_err(map_application_error)?;
    Ok(StatusCode::NO_CONTENT)
}

/**
 * Record an error of the caller's interface.
 */
pub(super) async fn report_interface_error(
    State(state): State<ApplicationState>,
    Extension(user): Extension<SessionUser>,
    Json(request): Json<InterfaceErrorRequest>,
) -> StatusCode {
    state.authorized(&user).record_interface_error(request);
    StatusCode::NO_CONTENT
}
