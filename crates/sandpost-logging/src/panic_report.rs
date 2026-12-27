//! Writes panics to the log before the program goes on or ends.

use crate::{
    crash::{CrashKind, CrashRecord},
    location::{LogHour, LogSource},
    queue::Queue,
    record::Record,
};
use std::{
    panic::PanicHookInfo,
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};
use tracing::Level;

/// How long a panicking thread waits for its entry to reach the disk.
const FLUSH_LIMIT: Duration = Duration::from_secs(2);

/// Name of the thread that writes, which must not wait for itself.
pub(crate) const WRITER_THREAD: &str = "sandpost-log-writer";

/**
 * Record every panic, then do what the program did before.
 */
pub(crate) fn install(queue: Arc<Queue>, directory: PathBuf, version: String) {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |information| {
        report(&queue, &directory, &version, information);
        previous(information);
    }));
}

/**
 * Write a panic with its stack and wait for the disk.
 */
fn report(queue: &Queue, directory: &Path, version: &str, information: &PanicHookInfo<'_>) {
    let thread = std::thread::current();
    let message = information
        .payload_as_str()
        .unwrap_or("a panic without a message");
    let mut record = Record::new(Level::ERROR, "panic", message);
    record.add_field("thread", thread.name().unwrap_or("unnamed"));
    if let Some(location) = information.location() {
        record.add_field("location", &location.to_string());
    }
    record.capture_backtrace();
    let hour = LogHour::containing(&record.instant);
    queue.push_important(record);
    if thread.name() == Some(WRITER_THREAD) {
        return;
    }
    // A panic that repeats within the hour would only rewrite the same file.
    let known = CrashRecord::read(directory, LogSource::Runtime)
        .is_some_and(|crash| crash.hour == hour && crash.kind == CrashKind::Panic);
    if !known {
        let _ = CrashRecord::new(LogSource::Runtime, CrashKind::Panic, hour, message, version)
            .write(directory);
    }
    queue.flush(FLUSH_LIMIT);
}
