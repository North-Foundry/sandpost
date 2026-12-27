//! Log files shared by every Sandpost host: one file per hour, written away from the threads that log.
//!
//! See `.agents/docs/logging.md` for the format, the retention rules and what must never be logged.

mod crash;
mod event_layer;
mod installation;
mod location;
mod panic_report;
mod queue;
mod reader;
mod record;
mod redaction;
mod report;
mod retention;
mod session;
mod writer;

pub use crash::{CrashKind, CrashRecord};
pub use installation::{
    LogFileSettings, Logging, LoggingError, LoggingSettings, file_filter, sandpost_level,
};
pub use location::{LogFile, LogHour, LogSource};
pub use reader::{LogEntry, LogLevel, LogPage, LogQuery, read_page, read_text};
pub use redaction::Redactor;
pub use report::{Report, ReportFile};
pub use retention::RetentionPolicy;

#[cfg(test)]
mod test_directory;
