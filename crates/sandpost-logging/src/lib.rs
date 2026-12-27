//! Log files shared by every Sandpost host: one file per hour, written away from the threads that log.
//!
//! See `.agents/docs/logging.md` for the format, the retention rules and what must never be logged.

mod crash;
mod event_layer;
mod installation;
mod location;
mod panic_report;
mod queue;
mod record;
mod retention;
mod session;
mod writer;

pub use crash::{CrashKind, CrashRecord};
pub use installation::{LogFileSettings, Logging, LoggingError, LoggingSettings};
pub use location::{LogFile, LogHour, LogSource};
pub use retention::RetentionPolicy;

#[cfg(test)]
mod test_directory;
