//! The thread that owns the runtime's log file.

use crate::{
    location::{LogFile, LogHour, LogSource},
    queue::{Batch, Queue},
    record::Record,
    retention::{self, RetentionPolicy},
};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};
use tracing::Level;

/// Size after which an hour continues in another file.
const MAXIMUM_FILE_BYTES: u64 = 20 * 1024 * 1024;

/// Least time between two complaints about a disk that cannot be written.
const COMPLAINT_INTERVAL: Duration = Duration::from_secs(60);

/// The file open for the current hour.
struct OpenFile {
    hour: LogHour,
    file: File,
    bytes: u64,
}

/// Appends entries to the file of their hour.
pub(crate) struct HourlyWriter {
    directory: PathBuf,
    source: LogSource,
    maximum_file_bytes: u64,
    open: Option<OpenFile>,
}

impl HourlyWriter {
    /**
     * Prepare to write one source's files; nothing is created yet.
     */
    pub(crate) fn new(directory: PathBuf, source: LogSource) -> Self {
        Self {
            directory,
            source,
            maximum_file_bytes: MAXIMUM_FILE_BYTES,
            open: None,
        }
    }

    /**
     * Append text to an hour's file, opening it if needed. Returns whether a new hour began.
     */
    pub(crate) fn append(&mut self, hour: LogHour, text: &str) -> io::Result<bool> {
        let new_hour = self.open.as_ref().is_none_or(|open| open.hour != hour);
        let full = self
            .open
            .as_ref()
            .is_some_and(|open| open.bytes >= self.maximum_file_bytes);
        if new_hour || full {
            self.open = None;
        }
        let open = match &mut self.open {
            Some(open) => open,
            closed => closed.insert(open_file(
                &self.directory,
                hour,
                self.source,
                self.maximum_file_bytes,
            )?),
        };
        if let Err(error) = open.file.write_all(text.as_bytes()) {
            // Reopen next time: the volume may have been replaced.
            self.open = None;
            return Err(error);
        }
        open.bytes += text.len() as u64;
        Ok(new_hour)
    }
}

/**
 * Open the hour's newest file for appending, or the next one when that is full. Only this user may
 * read what is created.
 */
fn open_file(
    directory: &Path,
    hour: LogHour,
    source: LogSource,
    maximum_file_bytes: u64,
) -> io::Result<OpenFile> {
    let newest = LogFile::list_day(directory, hour)?
        .into_iter()
        .filter(|file| file.hour == hour && file.source == source)
        .max_by_key(|file| file.part);
    let part = match newest {
        Some(file) if file.bytes >= maximum_file_bytes => file.part + 1,
        Some(file) => file.part,
        None => 1,
    };
    let path = LogFile::path(directory, hour, source, part);
    if let Some(parent) = path.parent() {
        create_private_directory(parent)?;
    }
    let mut options = OpenOptions::new();
    options.append(true).create(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let file = options.open(path)?;
    let bytes = file.metadata()?.len();
    Ok(OpenFile { hour, file, bytes })
}

/**
 * Create a directory and its parents, readable only by this user where the system supports it.
 */
pub(crate) fn create_private_directory(directory: &Path) -> io::Result<()> {
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
    builder.create(directory)
}

/**
 * Write everything the queue receives until it closes. A disk that fails loses entries, never the
 * program; standard error says so now and then.
 */
pub(crate) fn write_queue(queue: &Queue, directory: PathBuf, policy: RetentionPolicy) {
    let mut writer = HourlyWriter::new(directory.clone(), LogSource::Runtime);
    let mut last_complaint: Option<Instant> = None;
    while let Some(batch) = queue.take() {
        let count = batch.records.len();
        match write_batch(&mut writer, batch) {
            Ok(false) => {}
            Ok(true) => retention::clean(&directory, policy),
            Err(error) => {
                if last_complaint.is_none_or(|instant| instant.elapsed() > COMPLAINT_INTERVAL) {
                    last_complaint = Some(Instant::now());
                    let _ = writeln!(
                        io::stderr(),
                        "Sandpost cannot write its log files in {}: {error}",
                        directory.display()
                    );
                }
            }
        }
        queue.complete(count);
    }
}

/**
 * Write a batch with one system call per hour it covers. Returns whether a new hour began.
 */
fn write_batch(writer: &mut HourlyWriter, batch: Batch) -> io::Result<bool> {
    let mut records = batch.records;
    if batch.dropped > 0 {
        let message = format!(
            "{} log entries were dropped: too many at once",
            batch.dropped
        );
        records.push(Record::new(Level::WARN, "sandpost_logging", &message));
    }
    let mut new_hour = false;
    let mut text = String::new();
    let mut text_hour = None;
    for record in &records {
        let hour = LogHour::containing(&record.instant);
        if let Some(previous) = text_hour.replace(hour)
            && previous != hour
        {
            new_hour |= writer.append(previous, &text)?;
            text.clear();
        }
        text.push_str(&record.render());
    }
    if let Some(hour) = text_hour {
        new_hour |= writer.append(hour, &text)?;
    }
    Ok(new_hour)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_directory::TestDirectory;
    use chrono::NaiveDate;

    /**
     * Name an hour of 27 December 2026.
     */
    fn hour(hour: u32) -> LogHour {
        LogHour {
            date: NaiveDate::from_ymd_opt(2026, 12, 27).unwrap(),
            hour,
        }
    }

    /**
     * Each hour has its file, and a restart in the same hour continues it.
     */
    #[test]
    fn hours_have_their_own_files() {
        let directory = TestDirectory::new();
        let mut writer = HourlyWriter::new(directory.path().into(), LogSource::Runtime);
        assert!(writer.append(hour(14), "one\n").unwrap());
        assert!(!writer.append(hour(14), "two\n").unwrap());
        assert!(writer.append(hour(15), "three\n").unwrap());
        let mut restarted = HourlyWriter::new(directory.path().into(), LogSource::Runtime);
        restarted.append(hour(15), "four\n").unwrap();
        let read =
            |name| fs::read_to_string(directory.path().join("2026/12/27").join(name)).unwrap();
        assert_eq!(read("14-runtime.log"), "one\ntwo\n");
        assert_eq!(read("15-runtime.log"), "three\nfour\n");
    }

    /**
     * An hour that outgrows a file continues in the next one, also after a restart.
     */
    #[test]
    fn full_files_are_continued() {
        let directory = TestDirectory::new();
        let mut writer = HourlyWriter::new(directory.path().into(), LogSource::Runtime);
        writer.maximum_file_bytes = 4;
        writer.append(hour(14), "12345").unwrap();
        writer.append(hour(14), "67890").unwrap();
        let mut restarted = HourlyWriter::new(directory.path().into(), LogSource::Runtime);
        restarted.maximum_file_bytes = 4;
        restarted.append(hour(14), "x").unwrap();
        let files = LogFile::list(directory.path()).unwrap();
        let sizes: Vec<_> = files.iter().map(|file| (file.part, file.bytes)).collect();
        assert_eq!(sizes, [(1, 5), (2, 5), (3, 1)]);
    }

    /**
     * A directory that cannot be created is an error, and writing works once it can.
     */
    #[test]
    fn writing_recovers_after_a_failure() {
        let directory = TestDirectory::new();
        let logs = directory.path().join("logs");
        fs::write(&logs, "in the way").unwrap();
        let mut writer = HourlyWriter::new(logs.clone(), LogSource::Runtime);
        assert!(writer.append(hour(14), "lost").is_err());
        fs::remove_file(&logs).unwrap();
        assert!(writer.append(hour(14), "kept").unwrap());
    }
}
