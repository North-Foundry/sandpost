//! What is remembered of the last crash of each source, until an Owner dismisses it.

use crate::location::{LogHour, LogSource};
use chrono::{Local, SecondsFormat};
use serde::{Deserialize, Serialize};
use std::{
    fs, io,
    path::{Path, PathBuf},
};

/// How a program failed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CrashKind {
    /// Rust code panicked; the runtime may have gone on.
    Panic,
    /// The program ended without closing: killed, out of memory, or the computer went off.
    UncleanExit,
    /// JavaScript code of the app failed where nothing could handle it.
    UncaughtError,
    /// A window of the app died.
    WindowCrash,
}

/// The last crash of one source. The app writes its own with the same fields.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrashRecord {
    pub source: LogSource,
    pub kind: CrashKind,
    /// The hour whose log tells what happened.
    pub hour: LogHour,
    /// When it was noticed, which for an unclean exit is the next start.
    pub noticed_at: String,
    pub message: String,
    pub version: String,
}

impl CrashRecord {
    /**
     * Describe a crash noticed now.
     */
    pub fn new(
        source: LogSource,
        kind: CrashKind,
        hour: LogHour,
        message: &str,
        version: &str,
    ) -> Self {
        Self {
            source,
            kind,
            hour,
            noticed_at: Local::now().to_rfc3339_opts(SecondsFormat::Secs, false),
            message: message.to_owned(),
            version: version.to_owned(),
        }
    }

    /**
     * Return the hours whose logs are kept for this crash: its own and the one before.
     */
    pub fn hours(&self) -> [LogHour; 2] {
        [self.hour.previous(), self.hour]
    }

    /**
     * Read the last crash of a source; an absent or unreadable file means none.
     */
    pub fn read(directory: &Path, source: LogSource) -> Option<Self> {
        serde_json::from_slice(&fs::read(Self::path(directory, source)).ok()?).ok()
    }

    /**
     * Save this crash in place of the previous one of its source.
     */
    pub fn write(&self, directory: &Path) -> io::Result<()> {
        let path = Self::path(directory, self.source);
        let temporary = path.with_extension("json.new");
        fs::write(&temporary, serde_json::to_vec_pretty(self)?)?;
        fs::rename(temporary, path)
    }

    /**
     * Forget the last crash of a source, so that its logs age like the others.
     */
    pub fn dismiss(directory: &Path, source: LogSource) -> io::Result<()> {
        match fs::remove_file(Self::path(directory, source)) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
            _ => Ok(()),
        }
    }

    /**
     * Name the file that remembers a source's crash.
     */
    fn path(directory: &Path, source: LogSource) -> PathBuf {
        directory.join(format!("crash-{}.json", source.name()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_directory::TestDirectory;

    /**
     * The file keeps the names the desktop app writes.
     */
    #[test]
    fn records_written_by_the_app_are_read() {
        let directory = TestDirectory::new();
        fs::write(
            directory.path().join("crash-app.json"),
            r#"{"source":"app","kind":"window-crash","hour":{"date":"2026-12-27","hour":14},"noticedAt":"2026-12-27T14:03:00+01:00","message":"crashed","version":"0.6.0"}"#,
        )
        .unwrap();
        let crash = CrashRecord::read(directory.path(), LogSource::App).unwrap();
        assert_eq!((crash.kind, crash.hour.hour), (CrashKind::WindowCrash, 14));
        assert!(CrashRecord::read(directory.path(), LogSource::Runtime).is_none());
        CrashRecord::dismiss(directory.path(), LogSource::App).unwrap();
        CrashRecord::dismiss(directory.path(), LogSource::App).unwrap();
        assert!(CrashRecord::read(directory.path(), LogSource::App).is_none());
    }
}
