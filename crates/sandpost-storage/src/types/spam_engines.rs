//! Spam engine storage types.

/// What an Owner decided about one spam engine.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpamEngineConfiguration {
    /// The engine's identifier in the catalog.
    pub identifier: String,
    /// Whether the engine checks messages.
    pub enabled: bool,
    /// Whether the rules that come with the engine count, besides the user's.
    pub default_rules: bool,
    /// Name of the installed release, such as `4.0.3-1`; absent when none is installed.
    pub release: Option<String>,
}
