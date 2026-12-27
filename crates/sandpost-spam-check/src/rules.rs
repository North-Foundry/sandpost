//! The folder with the user's own rules.
use crate::{CustomRules, EngineSettings};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

/// Name, modification time and size of each rule file, to notice when the user changes one.
pub(crate) type RuleFiles = Vec<(PathBuf, Option<SystemTime>, u64)>;

/**
 * Return where the user's rules are: the chosen folder, or the engine's own below the shared one.
 */
pub(crate) fn rules_directory(
    settings: &EngineSettings,
    custom_rules: Option<&CustomRules>,
) -> Option<PathBuf> {
    let custom_rules = custom_rules?;
    settings.rules.clone().or_else(|| {
        settings
            .rules_root
            .as_ref()
            .map(|root| root.join(&custom_rules.directory))
    })
}

/**
 * List the files the engine reads from a rules folder; a missing or unreadable folder has none.
 */
pub(crate) async fn rule_files(directory: &Path, custom_rules: &CustomRules) -> RuleFiles {
    let mut files = RuleFiles::new();
    let Ok(mut entries) = tokio::fs::read_dir(directory).await else {
        return files;
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        let path = entry.path();
        let accepted = path
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| custom_rules.extensions.iter().any(|name| name == extension));
        // Follows links, because a rule file may live in another folder.
        if accepted
            && let Ok(metadata) = tokio::fs::metadata(&path).await
            && metadata.is_file()
        {
            files.push((path, metadata.modified().ok(), metadata.len()));
        }
    }
    files.sort();
    files
}
