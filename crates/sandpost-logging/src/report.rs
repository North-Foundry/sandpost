//! A problem report: the logs of two hours without personal data, ready to be shared.

use crate::{
    crash::CrashRecord,
    location::{LogHour, LogSource},
    reader::read_text,
    redaction::Redactor,
};
use std::{
    fmt::Write as _,
    io::{self, Cursor, Write as _},
    path::Path,
};
use zip::{CompressionMethod, ZipWriter, result::ZipError, write::SimpleFileOptions};

/// Most of each log in a report: its end. Compressed, a report stays below GitHub's limit.
const MAXIMUM_LOG_BYTES: u64 = 8 * 1024 * 1024;

/// One file of a report, already redacted.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReportFile {
    pub name: String,
    pub text: String,
}

/// The files of a report. What is shown and what is downloaded are the same text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Report {
    pub files: Vec<ReportFile>,
}

impl Report {
    /**
     * Collect an hour and the one before, with the crashes that happened in them. The facts, such as
     * the version, open the report.
     */
    pub fn prepare(directory: &Path, hour: LogHour, facts: &[(&str, String)]) -> io::Result<Self> {
        let mut redactor = Redactor::default();
        let hours = [hour.previous(), hour];
        let mut summary = String::from("Sandpost report\n\n");
        for (name, value) in facts {
            let _ = writeln!(summary, "{name}: {value}");
        }
        for crash in LogSource::ALL
            .into_iter()
            .filter_map(|source| CrashRecord::read(directory, source))
            .filter(|crash| hours.contains(&crash.hour))
        {
            let _ = writeln!(
                summary,
                "\nCrash of {}, version {}, noticed {}\n{:?}: {}",
                crash.source.name(),
                crash.version,
                crash.noticed_at,
                crash.kind,
                crash.message
            );
        }
        let mut files = vec![ReportFile {
            name: "report.txt".into(),
            text: redactor.redact(&summary),
        }];
        for hour in hours {
            for source in LogSource::ALL {
                if let Some(text) = read_text(directory, hour, source, MAXIMUM_LOG_BYTES)? {
                    files.push(ReportFile {
                        name: format!("{}-{:02}-{}.log", hour.date, hour.hour, source.name()),
                        text: redactor.redact(&text),
                    });
                }
            }
        }
        Ok(Self { files })
    }

    /**
     * Pack the files in a zip archive.
     */
    pub fn archive(&self) -> io::Result<Vec<u8>> {
        let mut archive = ZipWriter::new(Cursor::new(Vec::new()));
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        for file in &self.files {
            archive
                .start_file(file.name.as_str(), options)
                .map_err(archive_error)?;
            archive.write_all(file.text.as_bytes())?;
        }
        Ok(archive.finish().map_err(archive_error)?.into_inner())
    }
}

/**
 * Describe a failure of the archive as any other failure to write.
 */
fn archive_error(error: ZipError) -> io::Error {
    io::Error::other(error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{crash::CrashKind, location::LogFile, test_directory::TestDirectory};
    use std::{fs, io::Read};

    /**
     * A report holds two hours of both logs and the crash, names each value the same everywhere, and
     * its archive has exactly the text shown.
     */
    #[test]
    fn reports_are_redacted_and_packed() {
        let directory = TestDirectory::new();
        let hour = LogHour {
            date: "2026-12-27".parse().unwrap(),
            hour: 14,
        };
        for (hour, source, text) in [
            (hour.previous().previous(), LogSource::Runtime, "too old\n"),
            (hour.previous(), LogSource::Runtime, "mail for b@c.test\n"),
            (hour, LogSource::App, "sent to b@c.test from /Users/ann/x\n"),
        ] {
            let path = LogFile::path(directory.path(), hour, source, 1);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, text).unwrap();
        }
        CrashRecord::new(
            LogSource::App,
            CrashKind::WindowCrash,
            hour,
            "no space in /Users/ann",
            "1.2.3",
        )
        .write(directory.path())
        .unwrap();

        let report =
            Report::prepare(directory.path(), hour, &[("Version", "1.2.3".into())]).unwrap();
        let names: Vec<_> = report.files.iter().map(|file| file.name.as_str()).collect();
        assert_eq!(
            names,
            [
                "report.txt",
                "2026-12-27-13-runtime.log",
                "2026-12-27-14-app.log"
            ]
        );
        assert!(report.files[0].text.contains("Version: 1.2.3"));
        assert!(report.files[0].text.contains("WindowCrash: no space in ~"));
        assert_eq!(report.files[1].text, "mail for <email-1>\n");
        assert_eq!(report.files[2].text, "sent to <email-1> from ~/x\n");

        let mut archive = zip::ZipArchive::new(Cursor::new(report.archive().unwrap())).unwrap();
        assert_eq!(archive.len(), 3);
        let mut text = String::new();
        archive
            .by_name("2026-12-27-14-app.log")
            .unwrap()
            .read_to_string(&mut text)
            .unwrap();
        assert_eq!(text, report.files[2].text);
    }
}
