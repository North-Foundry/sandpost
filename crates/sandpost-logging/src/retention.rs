//! Deletion of old log files. The runtime does it for every source.

use crate::{
    crash::CrashRecord,
    location::{LogFile, LogHour, LogSource},
};
use chrono::{Days, Local, NaiveDate};
use std::{collections::HashMap, fs, path::Path};

/// How long log files stay, and how much space they may take together.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RetentionPolicy {
    /// Days kept, today included.
    pub days: u32,
    pub maximum_bytes: u64,
}

impl Default for RetentionPolicy {
    /**
     * Keep two weeks and 200 MB.
     */
    fn default() -> Self {
        Self {
            days: 14,
            maximum_bytes: 200 * 1024 * 1024,
        }
    }
}

/**
 * Delete what the policy no longer keeps. Failures are left for the next hour.
 */
pub(crate) fn clean(directory: &Path, policy: RetentionPolicy) {
    clean_on(directory, policy, Local::now().date_naive());
}

/**
 * Delete files older than the policy's days, then the oldest ones until the rest fits. The hours
 * around the last crash of each source stay, as does the newest file of each source.
 */
fn clean_on(directory: &Path, policy: RetentionPolicy, today: NaiveDate) {
    let Ok(files) = LogFile::list(directory) else {
        return;
    };
    let kept_hours: Vec<LogHour> = LogSource::ALL
        .into_iter()
        .filter_map(|source| CrashRecord::read(directory, source))
        .flat_map(|crash| crash.hours())
        .collect();
    let newest: HashMap<LogSource, &LogFile> =
        files.iter().map(|file| (file.source, file)).collect();
    let oldest_day = today
        .checked_sub_days(Days::new(u64::from(policy.days.saturating_sub(1))))
        .unwrap_or(today);
    let mut total: u64 = files.iter().map(|file| file.bytes).sum();
    for file in &files {
        let too_old = file.hour.date < oldest_day;
        if !too_old && total <= policy.maximum_bytes {
            break;
        }
        if kept_hours.contains(&file.hour) || newest[&file.source] == file {
            continue;
        }
        if fs::remove_file(&file.path).is_ok() {
            total = total.saturating_sub(file.bytes);
            remove_empty_parents(&file.path);
        }
    }
}

/**
 * Remove the day, month and year directories a deleted file leaves empty.
 */
fn remove_empty_parents(path: &Path) {
    for parent in path.ancestors().skip(1).take(3) {
        // Fails, as it should, while the directory still has something.
        if fs::remove_dir(parent).is_err() {
            return;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{crash::CrashKind, test_directory::TestDirectory};

    /**
     * Name an hour of a day of December 2026.
     */
    fn hour(day: u32, hour: u32) -> LogHour {
        LogHour {
            date: NaiveDate::from_ymd_opt(2026, 12, day).unwrap(),
            hour,
        }
    }

    /**
     * Create a log file of ten bytes.
     */
    fn create(directory: &Path, hour: LogHour, source: LogSource) {
        let path = LogFile::path(directory, hour, source, 1);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, "0123456789").unwrap();
    }

    /**
     * Name the hours that still have files.
     */
    fn remaining(directory: &Path) -> Vec<LogHour> {
        LogFile::list(directory)
            .unwrap()
            .into_iter()
            .map(|file| file.hour)
            .collect()
    }

    /**
     * Old days go, with their directories, and other files are never touched.
     */
    #[test]
    fn old_days_are_deleted() {
        let directory = TestDirectory::new();
        for day in [1, 13, 14, 27] {
            create(directory.path(), hour(day, 10), LogSource::Runtime);
        }
        fs::write(directory.path().join("2026/12/13/mine.txt"), "x").unwrap();
        let today = hour(27, 0).date;
        clean_on(directory.path(), RetentionPolicy::default(), today);
        assert_eq!(remaining(directory.path()), [hour(14, 10), hour(27, 10)]);
        assert!(!directory.path().join("2026/12/01").exists());
        assert!(directory.path().join("2026/12/13/mine.txt").exists());
    }

    /**
     * Too much space costs the oldest files, but not those of a crash or in use.
     */
    #[test]
    fn space_is_limited() {
        let directory = TestDirectory::new();
        create(directory.path(), hour(20, 9), LogSource::App);
        for index in 10..16 {
            create(directory.path(), hour(20, index), LogSource::Runtime);
        }
        CrashRecord::new(
            LogSource::Runtime,
            CrashKind::Panic,
            hour(20, 11),
            "broken",
            "1",
        )
        .write(directory.path())
        .unwrap();
        let policy = RetentionPolicy {
            days: 14,
            maximum_bytes: 40,
        };
        clean_on(directory.path(), policy, hour(20, 0).date);
        assert_eq!(
            remaining(directory.path()),
            [hour(20, 9), hour(20, 10), hour(20, 11), hour(20, 15)]
        );
    }
}
