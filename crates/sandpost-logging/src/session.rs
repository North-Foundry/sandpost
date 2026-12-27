//! Notices that the previous run of the runtime ended without closing.

use crate::{
    crash::{CrashKind, CrashRecord},
    location::{LogFile, LogHour, LogSource},
    writer::create_private_directory,
};
use chrono::Local;
use std::{
    fs::{File, OpenOptions},
    io::{self, Read, Seek, Write},
    path::Path,
    sync::{Mutex, PoisonError},
};

/// A file that is locked while the runtime runs and has content until it closes properly. The system
/// releases the lock however the process ends, so content without a lock is the trace of a crash.
pub(crate) struct Session(Mutex<File>);

impl Session {
    /**
     * Begin a run. Returns the crash the previous one left, or no session at all when another
     * runtime is using the same directory.
     */
    pub(crate) fn begin(
        directory: &Path,
        version: &str,
    ) -> io::Result<Option<(Self, Option<CrashRecord>)>> {
        create_private_directory(directory)?;
        let mut file = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(directory.join("runtime.session"))?;
        match file.try_lock() {
            Ok(()) => {}
            Err(std::fs::TryLockError::WouldBlock) => return Ok(None),
            Err(std::fs::TryLockError::Error(error)) => return Err(error),
        }
        let mut previous_version = String::new();
        file.read_to_string(&mut previous_version)?;
        let crash = if previous_version.trim().is_empty() {
            None
        } else {
            Some(record_unclean_exit(directory, previous_version.trim())?)
        };
        file.set_len(0)?;
        file.rewind()?;
        file.write_all(version.as_bytes())?;
        file.sync_all()?;
        Ok(Some((Self(Mutex::new(file)), crash)))
    }

    /**
     * End the run properly.
     */
    pub(crate) fn end(&self) {
        let file = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let _ = file.set_len(0);
        let _ = file.sync_all();
    }
}

/**
 * Remember an unclean exit in the last hour the runtime wrote. A panic already recorded for that
 * hour says more, so it stays.
 */
fn record_unclean_exit(directory: &Path, version: &str) -> io::Result<CrashRecord> {
    let hour = LogFile::list(directory)?
        .into_iter()
        .rfind(|file| file.source == LogSource::Runtime)
        .map_or_else(
            || LogHour::containing(&Local::now().fixed_offset()),
            |file| file.hour,
        );
    if let Some(recorded) = CrashRecord::read(directory, LogSource::Runtime)
        && recorded.hour == hour
        && recorded.kind == CrashKind::Panic
    {
        return Ok(recorded);
    }
    let crash = CrashRecord::new(
        LogSource::Runtime,
        CrashKind::UncleanExit,
        hour,
        "the runtime ended without closing",
        version,
    );
    crash.write(directory)?;
    Ok(crash)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_directory::TestDirectory;

    /**
     * Only a run that did not end properly leaves a crash for the next one.
     */
    #[test]
    fn unclean_exits_are_noticed_once() {
        let directory = TestDirectory::new();
        let (first, crash) = Session::begin(directory.path(), "1").unwrap().unwrap();
        assert!(crash.is_none());
        assert!(Session::begin(directory.path(), "1").unwrap().is_none());
        first.end();
        drop(first);
        let (second, crash) = Session::begin(directory.path(), "2").unwrap().unwrap();
        assert!(crash.is_none());
        drop(second);
        let (_third, crash) = Session::begin(directory.path(), "3").unwrap().unwrap();
        let crash = crash.unwrap();
        assert_eq!(
            (crash.kind, crash.version.as_str()),
            (CrashKind::UncleanExit, "2")
        );
    }
}
