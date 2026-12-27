//! Where log files are: `<year>/<month>/<day>/<hour>-<source>.log`, in the computer's local time.

use chrono::{DateTime, Datelike, Days, FixedOffset, NaiveDate, Timelike};
use serde::{Deserialize, Serialize};
use std::{
    fs, io,
    path::{Path, PathBuf},
};

/// The program that writes a log.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LogSource {
    /// The Rust runtime.
    Runtime,
    /// The desktop app: Electron, its Node.js server process and its interface.
    App,
}

impl LogSource {
    /// Every source, in the order files are listed.
    pub const ALL: [Self; 2] = [Self::Runtime, Self::App];

    /**
     * Return the name used in file names and in the API.
     */
    pub fn name(self) -> &'static str {
        match self {
            Self::Runtime => "runtime",
            Self::App => "app",
        }
    }
}

/// One hour of one day, as the computer's clock showed it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct LogHour {
    pub date: NaiveDate,
    pub hour: u32,
}

impl LogHour {
    /**
     * Return the hour an instant belongs to, in the instant's own offset.
     */
    pub fn containing(instant: &DateTime<FixedOffset>) -> Self {
        Self {
            date: instant.date_naive(),
            hour: instant.hour(),
        }
    }

    /**
     * Return the hour before this one, on the clock's face.
     */
    pub fn previous(self) -> Self {
        match self.hour.checked_sub(1) {
            Some(hour) => Self { hour, ..self },
            None => Self {
                date: self
                    .date
                    .checked_sub_days(Days::new(1))
                    .unwrap_or(self.date),
                hour: 23,
            },
        }
    }

    /**
     * Return the directory of this hour's day, relative to the log directory.
     */
    fn day_directory(self) -> PathBuf {
        PathBuf::from(format!("{:04}", self.date.year()))
            .join(format!("{:02}", self.date.month()))
            .join(format!("{:02}", self.date.day()))
    }
}

/// One log file on disk.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LogFile {
    pub hour: LogHour,
    pub source: LogSource,
    /// 1 for the hour's first file; more only when the hour outgrew the size of one file.
    pub part: u32,
    pub path: PathBuf,
    pub bytes: u64,
}

impl LogFile {
    /**
     * Build the path of a file below the log directory.
     */
    pub(crate) fn path(directory: &Path, hour: LogHour, source: LogSource, part: u32) -> PathBuf {
        let part_suffix = if part == 1 {
            String::new()
        } else {
            format!(".{part}")
        };
        directory.join(hour.day_directory()).join(format!(
            "{:02}-{}{part_suffix}.log",
            hour.hour,
            source.name()
        ))
    }

    /**
     * List every log file, oldest first. Anything that is not one, links included, is left out.
     */
    pub fn list(directory: &Path) -> io::Result<Vec<Self>> {
        let mut files = Vec::new();
        for (year, year_directory) in numbered_directories(directory, 4)? {
            for (month, month_directory) in numbered_directories(&year_directory, 2)? {
                for (day, day_directory) in numbered_directories(&month_directory, 2)? {
                    if let Some(date) = NaiveDate::from_ymd_opt(year as i32, month, day) {
                        files.extend(files_of_day(&day_directory, date)?);
                    }
                }
            }
        }
        files.sort_by_key(|file| (file.hour, file.source, file.part));
        Ok(files)
    }

    /**
     * List the files of one day, in no particular order.
     */
    pub(crate) fn list_day(directory: &Path, hour: LogHour) -> io::Result<Vec<Self>> {
        files_of_day(&directory.join(hour.day_directory()), hour.date)
    }
}

/**
 * Read the log files in one day's directory; a missing directory has none.
 */
fn files_of_day(directory: &Path, date: NaiveDate) -> io::Result<Vec<LogFile>> {
    let mut files = Vec::new();
    for entry in read_directory(directory)? {
        let name = entry.file_name();
        let Some((hour, source, part)) = name.to_str().and_then(parse_file_name) else {
            continue;
        };
        // Another process may have just deleted it.
        let Ok(metadata) = fs::symlink_metadata(entry.path()) else {
            continue;
        };
        if metadata.is_file() {
            files.push(LogFile {
                hour: LogHour { date, hour },
                source,
                part,
                path: entry.path(),
                bytes: metadata.len(),
            });
        }
    }
    Ok(files)
}

/**
 * Read `<hour>-<source>.log` or `<hour>-<source>.<part>.log`.
 */
fn parse_file_name(name: &str) -> Option<(u32, LogSource, u32)> {
    let (hour, rest) = name.strip_suffix(".log")?.split_once('-')?;
    let (source, part) = match rest.split_once('.') {
        Some((source, part)) => (source, part.parse().ok().filter(|part| *part > 1)?),
        None => (rest, 1),
    };
    let source = LogSource::ALL
        .into_iter()
        .find(|candidate| candidate.name() == source)?;
    Some((
        parse_digits(hour, 2).filter(|hour| *hour < 24)?,
        source,
        part,
    ))
}

/**
 * List the directories named with exactly this many digits; a missing parent has none.
 */
fn numbered_directories(directory: &Path, digits: usize) -> io::Result<Vec<(u32, PathBuf)>> {
    let mut directories = Vec::new();
    for entry in read_directory(directory)? {
        let number = entry
            .file_name()
            .to_str()
            .and_then(|name| parse_digits(name, digits));
        if let Some(number) = number
            && entry.file_type().is_ok_and(|kind| kind.is_dir())
        {
            directories.push((number, entry.path()));
        }
    }
    Ok(directories)
}

/**
 * Read a number written with exactly this many digits.
 */
fn parse_digits(text: &str, digits: usize) -> Option<u32> {
    (text.len() == digits && text.bytes().all(|byte| byte.is_ascii_digit()))
        .then(|| text.parse().ok())?
}

/**
 * Read a directory's entries, treating a missing one as empty.
 */
fn read_directory(directory: &Path) -> io::Result<Vec<fs::DirEntry>> {
    match fs::read_dir(directory) {
        Ok(entries) => entries.collect(),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_directory::TestDirectory;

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
     * Paths follow the documented layout, with a part number only after the first file.
     */
    #[test]
    fn paths_follow_the_layout() {
        let root = Path::new("logs");
        assert_eq!(
            LogFile::path(root, hour(9), LogSource::Runtime, 1),
            root.join("2026")
                .join("12")
                .join("27")
                .join("09-runtime.log")
        );
        assert!(LogFile::path(root, hour(14), LogSource::App, 3).ends_with("14-app.3.log"));
    }

    /**
     * Listing sorts by time and ignores everything that is not a log file.
     */
    #[test]
    fn listing_ignores_foreign_files() {
        let directory = TestDirectory::new();
        for (hour, source, part) in [
            (hour(14), LogSource::Runtime, 2),
            (hour(14), LogSource::Runtime, 1),
            (hour(9), LogSource::App, 1),
        ] {
            let path = LogFile::path(directory.path(), hour, source, part);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, "x").unwrap();
        }
        let day = directory.path().join("2026/12/27");
        for name in [
            "notes.log",
            "24-runtime.log",
            "14-runtime.1.log",
            "14-other.log",
            "9-app.log",
        ] {
            fs::write(day.join(name), "x").unwrap();
        }
        fs::create_dir_all(directory.path().join("2026/13/40")).unwrap();
        let listed: Vec<_> = LogFile::list(directory.path())
            .unwrap()
            .into_iter()
            .map(|file| (file.hour.hour, file.source, file.part))
            .collect();
        assert_eq!(
            listed,
            [
                (9, LogSource::App, 1),
                (14, LogSource::Runtime, 1),
                (14, LogSource::Runtime, 2)
            ]
        );
    }

    /**
     * The hour before midnight belongs to the day before.
     */
    #[test]
    fn previous_hour_crosses_midnight() {
        let previous = hour(0).previous();
        assert_eq!((previous.date.day(), previous.hour), (26, 23));
    }
}
