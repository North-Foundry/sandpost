//! Sets up logging for a whole process.

use crate::{
    event_layer::EventLayer,
    panic_report::{self, WRITER_THREAD},
    queue::Queue,
    reader::LogLevel,
    retention::RetentionPolicy,
    session::Session,
    writer,
};
use std::{path::PathBuf, sync::Arc, time::Duration};
use tracing::Level;
use tracing_subscriber::{
    EnvFilter, Layer,
    filter::{ParseError, Targets},
    layer::SubscriberExt,
    util::SubscriberInitExt,
};

/// How long closing waits for the last entries.
const FLUSH_LIMIT: Duration = Duration::from_secs(3);

/// What a host chooses about its logs.
#[derive(Debug, Clone)]
pub struct LoggingSettings {
    /// Tracing filter for standard error.
    pub console_filter: String,
    pub console_colors: bool,
    /// Log files; without them only standard error is used, as maintenance commands do.
    pub files: Option<LogFileSettings>,
}

/// What a host chooses about its log files.
#[derive(Debug, Clone)]
pub struct LogFileSettings {
    pub directory: PathBuf,
    /// Tracing filter for the files.
    pub filter: String,
    pub retention: RetentionPolicy,
    /// Version of Sandpost, kept with a crash.
    pub version: String,
}

/// Why logging could not be set up.
#[derive(Debug, thiserror::Error)]
pub enum LoggingError {
    #[error("invalid log filter `{filter}`: {source}")]
    Filter { filter: String, source: ParseError },
    #[error("the thread that writes logs could not start: {0}")]
    Thread(#[from] std::io::Error),
}

/// The logging of this process. Call [`Logging::finish`] before a normal exit.
#[derive(Clone, Default)]
pub struct Logging {
    queue: Option<Arc<Queue>>,
    session: Option<Arc<Session>>,
}

impl Logging {
    /**
     * Send events to standard error and to the log files, and panics to the files. If the process
     * already has a subscriber, that one stays and this returns a handle that does nothing.
     */
    pub fn install(settings: LoggingSettings) -> Result<Self, LoggingError> {
        let console = tracing_subscriber::fmt::layer()
            .with_writer(std::io::stderr)
            .with_ansi(settings.console_colors)
            .with_filter(parse_filter(&settings.console_filter)?);
        let Some(files) = settings.files else {
            let _ = tracing_subscriber::registry().with(console).try_init();
            return Ok(Self::default());
        };
        let queue = Arc::new(Queue::default());
        let layer = EventLayer::new(queue.clone()).with_filter(parse_filter(&files.filter)?);
        if tracing_subscriber::registry()
            .with(console)
            .with(layer)
            .try_init()
            .is_err()
        {
            return Ok(Self::default());
        }
        // The previous run's last hour must be known before this one writes.
        let session = Session::begin(&files.directory, &files.version);
        let writer_queue = queue.clone();
        let directory = files.directory.clone();
        std::thread::Builder::new()
            .name(WRITER_THREAD.into())
            .spawn(move || writer::write_queue(&writer_queue, directory, files.retention))?;
        panic_report::install(queue.clone(), files.directory, files.version);
        let session = match session {
            Ok(Some((session, crash))) => {
                if let Some(crash) = crash {
                    tracing::warn!(version = %crash.version, "the previous run ended without closing");
                }
                Some(Arc::new(session))
            }
            Ok(None) => {
                tracing::warn!("another runtime is writing in the same log directory");
                None
            }
            Err(error) => {
                tracing::warn!(%error, "an unclean exit could not be checked");
                None
            }
        };
        Ok(Self {
            queue: Some(queue),
            session,
        })
    }

    /**
     * Mark the run as ended properly and wait shortly for the last entries. Later ones are still
     * written if the process goes on.
     */
    pub fn finish(&self) {
        if let Some(session) = &self.session {
            session.end();
        }
        if let Some(queue) = &self.queue {
            queue.flush(FLUSH_LIMIT);
        }
    }
}

/**
 * Complete the level chosen for the files. `debug` and `trace` alone concern Sandpost: its libraries would
 * fill the disk. A filter with targets is kept as it is.
 */
pub fn file_filter(level: &str) -> String {
    let level = level.trim();
    match level.to_ascii_lowercase().as_str() {
        detail @ ("debug" | "trace") => format!("info,sandpost={detail}"),
        _ => level.to_owned(),
    }
}

/**
 * Report the most detailed level a filter keeps of Sandpost itself, for the hosts that write a log of
 * their own; `None` keeps nothing. A filter that also looks at spans counts as `info`.
 */
pub fn sandpost_level(filter: &str) -> Option<LogLevel> {
    let Ok(targets) = filter.parse::<Targets>() else {
        return Some(LogLevel::Info);
    };
    [
        (Level::TRACE, LogLevel::Trace),
        (Level::DEBUG, LogLevel::Debug),
        (Level::INFO, LogLevel::Info),
        (Level::WARN, LogLevel::Warn),
        (Level::ERROR, LogLevel::Error),
    ]
    .into_iter()
    .find(|(level, _)| targets.would_enable("sandpost", level))
    .map(|(_, level)| level)
}

/**
 * Read a tracing filter, naming it when it is wrong.
 */
fn parse_filter(filter: &str) -> Result<EnvFilter, LoggingError> {
    EnvFilter::try_new(filter).map_err(|source| LoggingError::Filter {
        filter: filter.to_owned(),
        source,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /**
     * A level alone details Sandpost only, and hosts learn the level a filter keeps.
     */
    #[test]
    fn levels_of_the_files() {
        for (written, filter, level) in [
            ("info", "info", Some(LogLevel::Info)),
            (" Debug ", "info,sandpost=debug", Some(LogLevel::Debug)),
            ("trace", "info,sandpost=trace", Some(LogLevel::Trace)),
            ("warn", "warn", Some(LogLevel::Warn)),
            (
                "warn,sandpost_smtp=debug",
                "warn,sandpost_smtp=debug",
                Some(LogLevel::Warn),
            ),
            ("off", "off", None),
        ] {
            assert_eq!(file_filter(written), filter);
            assert_eq!(sandpost_level(filter), level, "{filter}");
        }
    }
}
