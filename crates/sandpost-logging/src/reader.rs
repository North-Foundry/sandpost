//! Reads log files back: entries of one hour, both sources in one sequence, newest first.
//!
//! Callers name an hour and a source, never a path. Files are read from the start and only the
//! requested page is kept in memory, whatever their size.

use crate::{
    location::{LogFile, LogHour, LogSource},
    record::DETAIL_INDENTATION,
};
use chrono::{DateTime, FixedOffset};
use serde::{Deserialize, Serialize};
use std::{
    collections::VecDeque,
    fs::File,
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

/// Longest details returned for one entry; stack traces are far shorter.
const MAXIMUM_DETAIL_BYTES: usize = 64 * 1024;

/// How much an entry matters, from most to least.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LogLevel {
    Error,
    Warn,
    Info,
    Debug,
    Trace,
}

impl LogLevel {
    /**
     * Read the level written in a header.
     */
    fn parse(text: &str) -> Option<Self> {
        Some(match text {
            "ERROR" => Self::Error,
            "WARN" => Self::Warn,
            "INFO" => Self::Info,
            "DEBUG" => Self::Debug,
            "TRACE" => Self::Trace,
            _ => return None,
        })
    }
}

/// One entry of a log.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LogEntry {
    /// Position among all the entries of the hour, oldest first; a cursor for older pages.
    pub position: u64,
    pub source: LogSource,
    /// Instant with the offset of the computer that wrote it.
    pub time: DateTime<FixedOffset>,
    pub level: LogLevel,
    pub target: String,
    /// The message and its values.
    pub message: String,
    /// Causes and stack trace, one per line; empty when there are none.
    pub details: String,
}

/// Which entries of an hour are wanted.
#[derive(Debug, Clone)]
pub struct LogQuery {
    pub hour: LogHour,
    pub sources: Vec<LogSource>,
    /// Levels to keep; empty keeps all.
    pub levels: Vec<LogLevel>,
    /// Text to find anywhere in an entry, whatever its case; empty keeps all.
    pub text: String,
    /// Only entries before this position.
    pub before: Option<u64>,
    pub limit: usize,
}

/// A page of entries, newest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LogPage {
    pub entries: Vec<LogEntry>,
    /// The `before` of the next page; absent when there are no older entries.
    pub older: Option<u64>,
}

/**
 * Read the newest entries of an hour that a query asks for. An hour without files has none.
 */
pub fn read_page(directory: &Path, query: &LogQuery) -> io::Result<LogPage> {
    let mut readers = Vec::new();
    for source in LogSource::ALL {
        if query.sources.contains(&source) {
            readers.push(EntryReader::open(directory, query.hour, source)?);
        }
    }
    let text = query.text.to_lowercase();
    // One more than asked tells whether there is another page.
    let mut kept = VecDeque::with_capacity(query.limit + 1);
    let mut position = 0;
    while query.before.is_none_or(|before| position < before) {
        let Some(mut entry) = next_by_time(&mut readers)? else {
            break;
        };
        entry.position = position;
        position += 1;
        if (query.levels.is_empty() || query.levels.contains(&entry.level))
            && matches_text(&entry, &text)
        {
            if kept.len() > query.limit {
                kept.pop_front();
            }
            kept.push_back(entry);
        }
    }
    let has_older = kept.len() > query.limit;
    if has_older {
        kept.pop_front();
    }
    let older = has_older
        .then(|| kept.front().map(|entry| entry.position))
        .flatten();
    Ok(LogPage {
        entries: kept.into_iter().rev().collect(),
        older,
    })
}

/**
 * Read the end of an hour's log as text, at most this many bytes, starting at a whole line. Absent
 * when there is no such log.
 */
pub fn read_text(
    directory: &Path,
    hour: LogHour,
    source: LogSource,
    maximum_bytes: u64,
) -> io::Result<Option<String>> {
    let files = hour_files(directory, hour, source)?;
    if files.is_empty() {
        return Ok(None);
    }
    let total: u64 = files.iter().map(|file| file.bytes).sum();
    let mut skipped = total.saturating_sub(maximum_bytes);
    let cut = skipped > 0;
    let mut bytes = Vec::new();
    for file in files {
        if skipped >= file.bytes {
            skipped -= file.bytes;
            continue;
        }
        let Some(mut opened) = open_existing(&file.path)? else {
            continue;
        };
        opened.seek(SeekFrom::Start(skipped))?;
        // The file in use may grow while it is read.
        opened.take(file.bytes - skipped).read_to_end(&mut bytes)?;
        skipped = 0;
    }
    if cut {
        let start = bytes
            .iter()
            .position(|byte| *byte == b'\n')
            .map_or(bytes.len(), |end| end + 1);
        bytes.drain(..start);
    }
    Ok(Some(String::from_utf8_lossy(&bytes).into_owned()))
}

/**
 * List the files of one source in an hour, in the order they were written.
 */
fn hour_files(directory: &Path, hour: LogHour, source: LogSource) -> io::Result<Vec<LogFile>> {
    let mut files = LogFile::list_day(directory, hour)?;
    files.retain(|file| file.hour == hour && file.source == source);
    files.sort_by_key(|file| file.part);
    Ok(files)
}

/**
 * Open a file that cleaning may have just deleted.
 */
fn open_existing(path: &Path) -> io::Result<Option<File>> {
    match File::open(path) {
        Ok(file) => Ok(Some(file)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/**
 * Take the oldest of the entries that each source has next.
 */
fn next_by_time(readers: &mut [EntryReader]) -> io::Result<Option<LogEntry>> {
    let mut oldest: Option<(usize, DateTime<FixedOffset>)> = None;
    for (index, reader) in readers.iter_mut().enumerate() {
        if let Some(entry) = reader.peek()?
            && oldest.is_none_or(|(_, time)| entry.time < time)
        {
            oldest = Some((index, entry.time));
        }
    }
    Ok(oldest.and_then(|(index, _)| readers[index].next.take()))
}

/**
 * Report whether an entry contains a text already in lower case.
 */
fn matches_text(entry: &LogEntry, text: &str) -> bool {
    text.is_empty()
        || [&entry.message, &entry.target, &entry.details]
            .iter()
            .any(|part| part.to_lowercase().contains(text))
}

/// Reads the entries of one source in an hour, across the parts of its log.
struct EntryReader {
    source: LogSource,
    waiting: VecDeque<PathBuf>,
    current: Option<BufReader<File>>,
    /// Header of the entry after the one being read.
    header: Option<LogEntry>,
    next: Option<LogEntry>,
}

impl EntryReader {
    /**
     * Prepare to read; nothing is opened yet.
     */
    fn open(directory: &Path, hour: LogHour, source: LogSource) -> io::Result<Self> {
        Ok(Self {
            source,
            waiting: hour_files(directory, hour, source)?
                .into_iter()
                .map(|file| file.path)
                .collect(),
            current: None,
            header: None,
            next: None,
        })
    }

    /**
     * Look at the next entry without taking it.
     */
    fn peek(&mut self) -> io::Result<Option<&LogEntry>> {
        if self.next.is_none() {
            self.next = self.read_entry()?;
        }
        Ok(self.next.as_ref())
    }

    /**
     * Read a header and the details below it. Lines that belong to no entry are left out.
     */
    fn read_entry(&mut self) -> io::Result<Option<LogEntry>> {
        let mut entry = self.header.take();
        while let Some(line) = self.read_line()? {
            if let Some(detail) = line.strip_prefix(DETAIL_INDENTATION) {
                if let Some(entry) = &mut entry
                    && entry.details.len() + detail.len() < MAXIMUM_DETAIL_BYTES
                {
                    if !entry.details.is_empty() {
                        entry.details.push('\n');
                    }
                    entry.details.push_str(detail);
                }
            } else if let Some(header) = parse_header(&line, self.source) {
                if entry.is_some() {
                    self.header = Some(header);
                    return Ok(entry);
                }
                entry = Some(header);
            }
        }
        Ok(entry)
    }

    /**
     * Read a line, moving to the next part at the end of one.
     */
    fn read_line(&mut self) -> io::Result<Option<String>> {
        loop {
            if let Some(reader) = &mut self.current {
                let mut line = Vec::new();
                if reader.read_until(b'\n', &mut line)? > 0 {
                    let line = String::from_utf8_lossy(&line);
                    return Ok(Some(line.trim_end_matches(['\n', '\r']).to_owned()));
                }
            }
            let Some(path) = self.waiting.pop_front() else {
                return Ok(None);
            };
            self.current = open_existing(&path)?.map(BufReader::new);
        }
    }
}

/**
 * Read `<time> <level> [<target>] <message>`.
 */
fn parse_header(line: &str, source: LogSource) -> Option<LogEntry> {
    let (time, rest) = line.split_once(' ')?;
    let (level, rest) = rest.split_once(" [")?;
    let (target, message) = rest.split_once(']')?;
    Some(LogEntry {
        position: 0,
        source,
        time: DateTime::parse_from_rfc3339(time).ok()?,
        level: LogLevel::parse(level)?,
        target: target.to_owned(),
        message: message.trim_start().to_owned(),
        details: String::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_directory::TestDirectory;
    use std::fs;

    /**
     * Name the hour every test writes.
     */
    fn hour() -> LogHour {
        LogHour {
            date: "2026-12-27".parse().unwrap(),
            hour: 14,
        }
    }

    /**
     * Ask for everything in the hour.
     */
    fn everything() -> LogQuery {
        LogQuery {
            hour: hour(),
            sources: LogSource::ALL.to_vec(),
            levels: Vec::new(),
            text: String::new(),
            before: None,
            limit: 100,
        }
    }

    /**
     * Write one part of a log.
     */
    fn write(directory: &Path, source: LogSource, part: u32, text: &str) {
        let path = LogFile::path(directory, hour(), source, part);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    /**
     * Read the messages of a page.
     */
    fn messages(page: &LogPage) -> Vec<&str> {
        page.entries
            .iter()
            .map(|entry| entry.message.as_str())
            .collect()
    }

    /**
     * Prepare both logs, the runtime's in two parts.
     */
    fn sample() -> TestDirectory {
        let directory = TestDirectory::new();
        write(
            directory.path(),
            LogSource::Runtime,
            1,
            "2026-12-27T14:00:01.000+01:00 INFO [sandpost] one\n2026-12-27T14:00:03.000+01:00 ERROR [sandpost::x] three code=5\n    caused by: Locked\n    stack:\n      0: main\n",
        );
        write(
            directory.path(),
            LogSource::Runtime,
            2,
            "2026-12-27T14:00:05.000+01:00 DEBUG [sandpost] five\n",
        );
        write(
            directory.path(),
            LogSource::App,
            1,
            "torn line\n2026-12-27T14:00:02.000+01:00 INFO [main] two\n2026-12-27T13:00:04.000+00:00 WARN [ipc] four\n",
        );
        directory
    }

    /**
     * Both logs read as one, ordered by instant whatever the offset, across parts.
     */
    #[test]
    fn sources_are_merged_by_time() {
        let directory = sample();
        let page = read_page(directory.path(), &everything()).unwrap();
        assert_eq!(
            messages(&page),
            ["five", "four", "three code=5", "two", "one"]
        );
        assert_eq!(page.older, None);
        assert_eq!(
            page.entries[2].details,
            "caused by: Locked\nstack:\n  0: main"
        );
        assert_eq!(page.entries[2].target, "sandpost::x");
    }

    /**
     * Pages follow each other without gaps, with and without filters.
     */
    #[test]
    fn pages_continue_from_the_cursor() {
        let directory = sample();
        let mut query = LogQuery {
            limit: 2,
            ..everything()
        };
        let mut seen = Vec::new();
        loop {
            let page = read_page(directory.path(), &query).unwrap();
            seen.extend(messages(&page).into_iter().map(str::to_owned));
            query.before = page.older;
            if page.older.is_none() {
                break;
            }
        }
        assert_eq!(seen, ["five", "four", "three code=5", "two", "one"]);
    }

    /**
     * Level, source and text narrow the entries; text also looks inside details.
     */
    #[test]
    fn filters_narrow_the_entries() {
        let directory = sample();
        let find = |change: &dyn Fn(&mut LogQuery)| {
            let mut query = everything();
            change(&mut query);
            let page = read_page(directory.path(), &query).unwrap();
            messages(&page)
                .into_iter()
                .map(str::to_owned)
                .collect::<Vec<_>>()
        };
        assert_eq!(
            find(&|query| query.levels = vec![LogLevel::Error, LogLevel::Warn]),
            ["four", "three code=5"]
        );
        assert_eq!(
            find(&|query| query.sources = vec![LogSource::App]),
            ["four", "two"]
        );
        assert_eq!(
            find(&|query| query.text = "LOCKED".into()),
            ["three code=5"]
        );
        assert!(find(&|query| query.hour = hour().previous()).is_empty());
    }

    /**
     * A download joins the parts, and a long one keeps its end from a whole line.
     */
    #[test]
    fn text_is_joined_and_cut_at_a_line() {
        let directory = sample();
        let read = |source, bytes| read_text(directory.path(), hour(), source, bytes).unwrap();
        let whole = read(LogSource::Runtime, 1 << 20).unwrap();
        assert!(whole.starts_with("2026-12-27T14:00:01") && whole.ends_with("five\n"));
        assert_eq!(
            read(LogSource::Runtime, 60).unwrap(),
            "2026-12-27T14:00:05.000+01:00 DEBUG [sandpost] five\n"
        );
        assert!(
            read_text(directory.path(), hour().previous(), LogSource::App, 1 << 20)
                .unwrap()
                .is_none()
        );
    }
}
