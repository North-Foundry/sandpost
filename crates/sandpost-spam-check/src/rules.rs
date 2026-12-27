//! The folders with the user's own rules.
use crate::{CustomRules, EngineDescriptor, EngineSettings};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

/// Name, modification time and size of each rule file, to notice when the user changes one.
pub(crate) type RuleFiles = Vec<(PathBuf, Option<SystemTime>, u64)>;

/// One folder with rules of the user's own and the versions it is for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RulesLevel {
    /// `4` for every 4.x, `4.0.3` for that version alone, or nothing for all of them.
    pub version: Option<String>,
    /// Whether or not it exists; a missing folder has no rules.
    pub directory: PathBuf,
}

/**
 * Return the series a version belongs to: `4` for `4.0.3`.
 */
pub fn version_series(version: &str) -> &str {
    version.split('.').next().unwrap_or(version)
}

/**
 * Return where the user's rules are, from those for every version to those for this one alone.
 *
 * They are read in this order and the last one wins. An engine that reads a single folder has only
 * the first. The first is the chosen folder, or the one named after the engine below the shared one.
 */
pub(crate) fn rules_levels(
    settings: &EngineSettings,
    descriptor: &EngineDescriptor,
) -> Vec<RulesLevel> {
    let Some(custom_rules) = &descriptor.custom_rules else {
        return Vec::new();
    };
    let shared = settings.rules_root.as_ref();
    let Some(root) = settings
        .rules
        .clone()
        .or_else(|| shared.map(|shared| shared.join(&descriptor.identifier)))
    else {
        return Vec::new();
    };
    let version = descriptor.version.as_str();
    let mut versions = Vec::new();
    if custom_rules.layers {
        versions.push(version_series(version));
        // A version such as `4` is its own series.
        if version_series(version) != version {
            versions.push(version);
        }
    }
    let specific: Vec<_> = versions
        .into_iter()
        .map(|version| RulesLevel {
            directory: root.join(version),
            version: Some(version.to_owned()),
        })
        .collect();
    let mut levels = vec![RulesLevel {
        version: None,
        directory: root,
    }];
    levels.extend(specific);
    levels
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
