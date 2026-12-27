//! Descriptors of engine packages.
use crate::catalog::is_plain_name;
use crate::{PROTOCOL_VERSION, SpamCheckError};
use serde::{Deserialize, Serialize};
use std::path::{Component, Path};

/// Name of the descriptor inside a package.
const DESCRIPTOR_FILE: &str = "engine.json";

/// What an engine is, how to start it and how to read its score.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EngineDescriptor {
    #[serde(rename = "id")]
    pub identifier: String,
    pub name: String,
    pub version: String,
    /// Increases when the same engine version is packaged again.
    pub revision: u32,
    pub protocol: u32,
    /// Shown when no catalog lists the installed engine; empty unless it is an HTTPS address.
    #[serde(default)]
    pub homepage: String,
    #[serde(default)]
    pub license: String,
    pub score: ScoreDescriptor,
    /// Program, relative to the package, followed by its arguments.
    pub command: Vec<String>,
    /// Whether the engine can work without its own rules.
    #[serde(default)]
    pub default_rules: DefaultRules,
    /// Absent when the engine has no rules of the user's own.
    #[serde(default)]
    pub custom_rules: Option<CustomRules>,
}

/// How to read an engine's number.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScoreDescriptor {
    pub kind: ScoreKind,
    #[serde(default)]
    pub spam_direction: SpamDirection,
    /// Digits to show after the decimal separator.
    #[serde(default)]
    pub decimals: u8,
}

/// What kind of number an engine gives.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScoreKind {
    /// Points on a scale of the engine's own.
    Points,
    /// A probability from 0 to 1.
    Probability,
    /// Only a verdict, without a number.
    None,
}

/// Which end of the scale means spam.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SpamDirection {
    #[default]
    Higher,
    Lower,
}

/// The rules that come with an engine.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct DefaultRules {
    /// They can be left out, so only the user's rules count.
    #[serde(default)]
    pub optional: bool,
}

/// The rule files a user can add to an engine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CustomRules {
    /// Default folder, relative to the user's Sandpost folder.
    pub directory: String,
    pub extensions: Vec<String>,
    /// Folder of the package with commented examples.
    #[serde(default)]
    pub template: Option<String>,
    /// Whether the engine reads several folders in order, so some rules can be for one version only.
    #[serde(default)]
    pub layers: bool,
}

impl EngineDescriptor {
    /**
     * Read and check the descriptor of an extracted package.
     *
     * The program must be inside the package, so a descriptor can never name a system command.
     */
    pub async fn load(package: &Path) -> Result<Self, SpamCheckError> {
        let path = package.join(DESCRIPTOR_FILE);
        let content = tokio::fs::read(&path).await.map_err(|error| {
            SpamCheckError::InvalidPackage(format!("{DESCRIPTOR_FILE}: {error}"))
        })?;
        let mut descriptor: Self = serde_json::from_slice(&content).map_err(|error| {
            SpamCheckError::InvalidPackage(format!("{DESCRIPTOR_FILE}: {error}"))
        })?;
        if descriptor.protocol != PROTOCOL_VERSION {
            return Err(SpamCheckError::UnsupportedProtocol(descriptor.protocol));
        }
        // The version names a folder of the user's rules.
        if !is_plain_name(&descriptor.version) {
            return Err(SpamCheckError::InvalidPackage(
                "the version is not valid".into(),
            ));
        }
        if !descriptor.homepage.starts_with("https://") {
            descriptor.homepage.clear();
        }
        let program = descriptor.command.first().map(Path::new);
        if !program.is_some_and(is_inside_package) {
            return Err(SpamCheckError::InvalidPackage(
                "the program must be inside the package".into(),
            ));
        }
        if descriptor.custom_rules.as_ref().is_some_and(|rules| {
            !is_inside_package(Path::new(&rules.directory))
                || rules
                    .template
                    .as_ref()
                    .is_some_and(|template| !is_inside_package(Path::new(template)))
        }) {
            return Err(SpamCheckError::InvalidPackage(
                "the rules folders must be relative".into(),
            ));
        }
        Ok(descriptor)
    }
}

/**
 * Whether a relative path names something below the folder it is joined to.
 */
fn is_inside_package(path: &Path) -> bool {
    path.components().next().is_some()
        && path
            .components()
            .all(|component| matches!(component, Component::Normal(_)))
}
