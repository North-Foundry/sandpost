//! Adapters for log files, which the application lets only Owners read.

use crate::NativeRuntime;
use crate::boundary::{application_error, deserialize, serialize};
use napi::{Error, Result, Status, bindgen_prelude::Buffer};
use napi_derive::napi;
use sandpost_application::{ApplicationError, LogDate, LogEntriesRequest, LogSource};
use serde::Deserialize;
use serde_json::Value;

/// One hour's log of one source.
#[derive(Deserialize)]
struct LogFileRequest {
    date: LogDate,
    hour: u32,
    source: LogSource,
}

/// The hour a report is about.
#[derive(Deserialize)]
struct ReportRequest {
    date: LogDate,
    hour: u32,
}

/**
 * Map failures, naming the missing log instead of a missing message.
 */
fn log_error(error: ApplicationError) -> Error {
    match error {
        ApplicationError::NotFound => Error::new(Status::GenericFailure, "item not found"),
        error => application_error(error),
    }
}

#[napi]
impl NativeRuntime {
    /**
     * List the logs and the crashes that wait to be seen.
     */
    #[napi]
    pub async fn logs_overview(&self) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        serialize(
            self.application
                .authorized(&user)
                .log_overview()
                .await
                .map_err(log_error)?,
        )
    }

    /**
     * Read a page of an hour's entries.
     */
    #[napi]
    pub async fn logs_entries(&self, input: Value) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        let request: LogEntriesRequest = deserialize(input, "log request")?;
        serialize(
            self.application
                .authorized(&user)
                .log_entries(request)
                .await
                .map_err(log_error)?,
        )
    }

    /**
     * Read an hour's log as it is on disk.
     */
    #[napi]
    pub async fn logs_file(&self, input: Value) -> Result<Buffer> {
        let user = self.ensure_authenticated().await?;
        let request: LogFileRequest = deserialize(input, "log request")?;
        Ok(self
            .application
            .authorized(&user)
            .log_file(request.date, request.hour, request.source)
            .await
            .map_err(log_error)?
            .into())
    }

    /**
     * Show a report of an hour and the one before, without personal data.
     */
    #[napi]
    pub async fn logs_report(&self, input: Value) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        let request: ReportRequest = deserialize(input, "log request")?;
        serialize(
            self.application
                .authorized(&user)
                .log_report(request.date, request.hour)
                .await
                .map_err(log_error)?,
        )
    }

    /**
     * Pack the same report in a zip archive.
     */
    #[napi]
    pub async fn logs_report_archive(&self, input: Value) -> Result<Buffer> {
        let user = self.ensure_authenticated().await?;
        let request: ReportRequest = deserialize(input, "log request")?;
        Ok(self
            .application
            .authorized(&user)
            .log_report_archive(request.date, request.hour)
            .await
            .map_err(log_error)?
            .into())
    }

    /**
     * Forget the last crash of a source.
     */
    #[napi]
    pub async fn logs_dismiss_crash(&self, source: Value) -> Result<()> {
        let user = self.ensure_authenticated().await?;
        self.application
            .authorized(&user)
            .dismiss_crash(deserialize(source, "log source")?)
            .await
            .map_err(log_error)
    }
}
