//! The log files of this computer, shown to Owners.
//!
//! Requests name a day, an hour and a source: no path ever comes from outside. Files are read away
//! from the threads that serve mail and requests.

use crate::{Application, ApplicationError, AuthorizedApplication};
use chrono::NaiveDate;
use sandpost_logging::{
    CrashKind, CrashRecord, LogFile, LogHour, LogLevel, LogPage, LogQuery, LogSource, Report,
    read_page, read_text,
};
use serde::{Deserialize, Serialize};
use std::{
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    time::{SystemTime, UNIX_EPOCH},
};

/// Most entries in one page.
const MAXIMUM_PAGE: usize = 200;

/// Longest text searched for.
const MAXIMUM_SEARCH_BYTES: usize = 256;

/// Most of one hour's log in a download: its end.
const MAXIMUM_DOWNLOAD_BYTES: u64 = 32 * 1024 * 1024;

/// Most errors of browsers recorded in one minute, from everybody together.
const INTERFACE_ERRORS_PER_MINUTE: u64 = 20;

/// Longest error report accepted from a browser.
const MAXIMUM_REPORT_BYTES: usize = 16 * 1024;

/// Most of each file shown before a report is downloaded: its end.
const MAXIMUM_PREVIEW_BYTES: usize = 128 * 1024;

/// Where logs are, and how many browser errors this minute had.
#[derive(Default)]
pub(crate) struct LogAccess {
    directory: Option<PathBuf>,
    interface_errors: AtomicU64,
}

/// What the logs hold.
#[derive(Debug, Serialize)]
pub struct LogOverview {
    /// False when the configuration writes no files.
    pub enabled: bool,
    /// One for each hour and source, newest first.
    pub files: Vec<LogFileSummary>,
    /// Crashes nobody has dismissed.
    pub crashes: Vec<CrashSummary>,
}

/// One hour's log of one source, whatever the number of its files.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct LogFileSummary {
    pub date: NaiveDate,
    pub hour: u32,
    pub source: LogSource,
    pub bytes: u64,
}

/// The last crash of a source.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct CrashSummary {
    pub source: LogSource,
    pub kind: CrashKind,
    pub date: NaiveDate,
    pub hour: u32,
    /// When it was noticed.
    pub noticed: String,
    pub message: String,
    pub version: String,
}

/// A report to look at before sharing it.
#[derive(Debug, Serialize)]
pub struct LogReportPreview {
    pub version: String,
    pub system: String,
    pub files: Vec<LogReportFile>,
}

/// One file of a report.
#[derive(Debug, Serialize)]
pub struct LogReportFile {
    pub name: String,
    pub bytes: usize,
    /// The text without personal data; only its end when it is long.
    pub text: String,
    /// Whether the archive has more than this text.
    pub shortened: bool,
}

/// Which entries to read.
#[derive(Debug, Deserialize)]
pub struct LogEntriesRequest {
    pub date: NaiveDate,
    pub hour: u32,
    /// Both when absent.
    pub source: Option<LogSource>,
    /// Levels separated by commas; all when absent.
    #[serde(default)]
    pub levels: String,
    #[serde(default)]
    pub text: String,
    pub before: Option<u64>,
    pub limit: Option<usize>,
}

/// An error that happened in somebody's browser.
#[derive(Debug, Deserialize)]
pub struct InterfaceErrorRequest {
    pub message: String,
    pub stack: Option<String>,
}

impl Application {
    /**
     * Let Owners read the logs in a directory; without one there are none.
     */
    pub fn with_log_directory(mut self, directory: Option<PathBuf>) -> Self {
        self.logs = Arc::new(LogAccess {
            directory,
            ..LogAccess::default()
        });
        self
    }
}

impl AuthorizedApplication {
    /**
     * List the logs and the crashes that wait to be seen.
     */
    pub async fn log_overview(&self) -> Result<LogOverview, ApplicationError> {
        self.require_owner().await?;
        let Some(directory) = self.application.logs.directory.clone() else {
            return Ok(LogOverview {
                enabled: false,
                files: Vec::new(),
                crashes: Vec::new(),
            });
        };
        read_files(move || {
            let mut files: Vec<LogFileSummary> = Vec::new();
            for file in LogFile::list(&directory)? {
                match files.last_mut() {
                    Some(last)
                        if (last.date, last.hour, last.source)
                            == (file.hour.date, file.hour.hour, file.source) =>
                    {
                        last.bytes += file.bytes;
                    }
                    _ => files.push(LogFileSummary {
                        date: file.hour.date,
                        hour: file.hour.hour,
                        source: file.source,
                        bytes: file.bytes,
                    }),
                }
            }
            files.reverse();
            let crashes = LogSource::ALL
                .into_iter()
                .filter_map(|source| CrashRecord::read(&directory, source))
                .map(CrashSummary::from)
                .collect();
            Ok(LogOverview {
                enabled: true,
                files,
                crashes,
            })
        })
        .await
    }

    /**
     * Read a page of an hour's entries, newest first.
     */
    pub async fn log_entries(
        &self,
        request: LogEntriesRequest,
    ) -> Result<LogPage, ApplicationError> {
        self.require_owner().await?;
        let hour = parse_hour(request.date, request.hour)?;
        let limit = request.limit.unwrap_or(MAXIMUM_PAGE);
        if !(1..=MAXIMUM_PAGE).contains(&limit) {
            return Err(ApplicationError::InvalidInput(format!(
                "limit must be between 1 and {MAXIMUM_PAGE}"
            )));
        }
        if request.text.len() > MAXIMUM_SEARCH_BYTES {
            return Err(ApplicationError::InvalidInput(format!(
                "text must have at most {MAXIMUM_SEARCH_BYTES} bytes"
            )));
        }
        let query = LogQuery {
            hour,
            sources: request
                .source
                .map_or_else(|| LogSource::ALL.to_vec(), |source| vec![source]),
            levels: parse_levels(&request.levels)?,
            text: request.text.trim().to_owned(),
            before: request.before,
            limit,
        };
        let directory = self.log_directory()?;
        read_files(move || read_page(&directory, &query)).await
    }

    /**
     * Read the end of an hour's log as it is on disk, without hiding anything.
     */
    pub async fn log_file(
        &self,
        date: NaiveDate,
        hour: u32,
        source: LogSource,
    ) -> Result<Vec<u8>, ApplicationError> {
        self.require_owner().await?;
        let hour = parse_hour(date, hour)?;
        let directory = self.log_directory()?;
        read_files(move || read_text(&directory, hour, source, MAXIMUM_DOWNLOAD_BYTES))
            .await?
            .map(String::into_bytes)
            .ok_or(ApplicationError::NotFound)
    }

    /**
     * Show what a report of an hour and the one before would contain, without personal data.
     */
    pub async fn log_report(
        &self,
        date: NaiveDate,
        hour: u32,
    ) -> Result<LogReportPreview, ApplicationError> {
        let report = self.prepare_report(date, hour).await?;
        let files = report
            .files
            .into_iter()
            .map(|file| {
                let start = file
                    .text
                    .ceil_char_boundary(file.text.len().saturating_sub(MAXIMUM_PREVIEW_BYTES));
                LogReportFile {
                    name: file.name,
                    bytes: file.text.len(),
                    text: file.text[start..].to_owned(),
                    shortened: start > 0,
                }
            })
            .collect();
        Ok(LogReportPreview {
            version: env!("CARGO_PKG_VERSION").into(),
            system: system_name(),
            files,
        })
    }

    /**
     * Pack the same report in a zip archive.
     */
    pub async fn log_report_archive(
        &self,
        date: NaiveDate,
        hour: u32,
    ) -> Result<Vec<u8>, ApplicationError> {
        let report = self.prepare_report(date, hour).await?;
        read_files(move || report.archive()).await
    }

    /**
     * Collect a report for an Owner.
     */
    async fn prepare_report(&self, date: NaiveDate, hour: u32) -> Result<Report, ApplicationError> {
        self.require_owner().await?;
        let hour = parse_hour(date, hour)?;
        let directory = self.log_directory()?;
        let facts = [
            ("Version", env!("CARGO_PKG_VERSION").to_owned()),
            ("System", system_name()),
        ];
        read_files(move || Report::prepare(&directory, hour, &facts)).await
    }

    /**
     * Forget a crash, so that its logs age like the others.
     */
    pub async fn dismiss_crash(&self, source: LogSource) -> Result<(), ApplicationError> {
        self.require_owner().await?;
        let directory = self.log_directory()?;
        read_files(move || CrashRecord::dismiss(&directory, source)).await
    }

    /**
     * Record an error of the interface in this user's browser. Anyone signed in may, a limited number
     * of times a minute: more are ignored, because an interface that fails repeats itself.
     */
    pub fn record_interface_error(&self, request: InterfaceErrorRequest) {
        if !self.application.logs.accepts_interface_error() {
            return;
        }
        let message = shortened(&request.message);
        match request.stack.as_deref().map(shortened) {
            Some(stack) => {
                tracing::warn!(target: "interface", user = %self.user_identifier, %stack, "{message}");
            }
            None => tracing::warn!(target: "interface", user = %self.user_identifier, "{message}"),
        }
    }

    /**
     * Return where logs are, or say that there are none.
     */
    fn log_directory(&self) -> Result<PathBuf, ApplicationError> {
        self.application
            .logs
            .directory
            .clone()
            .ok_or(ApplicationError::NotFound)
    }
}

impl LogAccess {
    /**
     * Count one browser error, refusing those beyond the minute's limit. The minute and its count
     * share one number, so that no lock is needed.
     */
    fn accepts_interface_error(&self) -> bool {
        let minute = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_secs() / 60);
        let first = minute << 16;
        self.interface_errors
            .try_update(Ordering::Relaxed, Ordering::Relaxed, |current| {
                if current >> 16 != minute {
                    Some(first + 1)
                } else if current - first < INTERFACE_ERRORS_PER_MINUTE {
                    Some(current + 1)
                } else {
                    None
                }
            })
            .is_ok()
    }
}

impl From<CrashRecord> for CrashSummary {
    /**
     * Keep what an Owner reads about a crash.
     */
    fn from(crash: CrashRecord) -> Self {
        Self {
            source: crash.source,
            kind: crash.kind,
            date: crash.hour.date,
            hour: crash.hour.hour,
            noticed: crash.noticed_at,
            message: crash.message,
            version: crash.version,
        }
    }
}

/**
 * Name the operating system and the processor.
 */
fn system_name() -> String {
    format!("{} {}", std::env::consts::OS, std::env::consts::ARCH)
}

/**
 * Read the disk on a thread where waiting is allowed.
 */
async fn read_files<Output: Send + 'static>(
    read: impl FnOnce() -> std::io::Result<Output> + Send + 'static,
) -> Result<Output, ApplicationError> {
    tokio::task::spawn_blocking(read)
        .await
        .map_err(|error| ApplicationError::Io(std::io::Error::other(error)))?
        .map_err(ApplicationError::Io)
}

/**
 * Accept only an hour that a clock can show.
 */
fn parse_hour(date: NaiveDate, hour: u32) -> Result<LogHour, ApplicationError> {
    if hour > 23 {
        return Err(ApplicationError::InvalidInput(
            "hour must be between 0 and 23".into(),
        ));
    }
    Ok(LogHour { date, hour })
}

/**
 * Read the names of levels separated by commas.
 */
fn parse_levels(levels: &str) -> Result<Vec<LogLevel>, ApplicationError> {
    levels
        .split(',')
        .filter(|name| !name.is_empty())
        .map(|name| {
            serde_json::from_value(serde_json::Value::from(name))
                .map_err(|_| ApplicationError::InvalidInput("unknown log level".into()))
        })
        .collect()
}

/**
 * Cut a text from outside to the longest report accepted.
 */
fn shortened(text: &str) -> &str {
    &text[..text.floor_char_boundary(MAXIMUM_REPORT_BYTES)]
}

#[cfg(test)]
mod tests {
    use super::*;

    /**
     * A failing interface cannot fill the log.
     */
    #[test]
    fn interface_errors_are_limited_each_minute() {
        let logs = LogAccess::default();
        let accepted = (0..100).filter(|_| logs.accepts_interface_error()).count() as u64;
        // The clock may enter another minute meanwhile.
        assert!(
            accepted == INTERFACE_ERRORS_PER_MINUTE || accepted == 2 * INTERFACE_ERRORS_PER_MINUTE
        );
        logs.interface_errors.store(1, Ordering::Relaxed);
        assert!(logs.accepts_interface_error());
    }

    /**
     * Only real hours and levels are accepted.
     */
    #[test]
    fn requests_are_validated() {
        let date = "2026-12-27".parse().unwrap();
        assert!(parse_hour(date, 23).is_ok() && parse_hour(date, 24).is_err());
        assert_eq!(
            parse_levels("error,warn").unwrap(),
            [LogLevel::Error, LogLevel::Warn]
        );
        assert!(parse_levels("").unwrap().is_empty());
        assert!(parse_levels("loud").is_err());
    }
}
