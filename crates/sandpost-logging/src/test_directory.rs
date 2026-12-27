//! Temporary directories for tests, removed when they end.

use std::path::{Path, PathBuf};

/// A directory of its own for one test.
pub(crate) struct TestDirectory(PathBuf);

impl TestDirectory {
    /**
     * Create an empty directory.
     */
    pub(crate) fn new() -> Self {
        let path = std::env::temp_dir().join(format!("sandpost-logging-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }

    /**
     * Return the directory's path.
     */
    pub(crate) fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TestDirectory {
    /**
     * Remove the directory and what the test left in it.
     */
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
