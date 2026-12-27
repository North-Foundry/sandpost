//! The common result of every engine.
use serde::{Deserialize, Serialize};

/// What an engine says about one message; at least a score or a verdict is present.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpamReport {
    #[serde(default)]
    pub score: Option<SpamScore>,
    /// The engine's own opinion, reported as such.
    #[serde(default)]
    pub engine_verdict: Option<EngineVerdict>,
    /// The reasons behind the result, in the engine's order.
    #[serde(default)]
    pub findings: Vec<Finding>,
}

/// A number on the engine's own scale; the descriptor says how to read it.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct SpamScore {
    pub value: f64,
    /// Where the engine starts calling a message spam, with the settings now in use.
    #[serde(default)]
    pub threshold: Option<f64>,
    #[serde(default)]
    pub minimum: Option<f64>,
    #[serde(default)]
    pub maximum: Option<f64>,
}

/// The engine's own opinion of a message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EngineVerdict {
    pub is_spam: bool,
    /// The engine's own words, when it has any.
    #[serde(default)]
    pub label: Option<String>,
}

/// One reason behind a result, such as a rule that matched.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Finding {
    pub name: String,
    #[serde(default)]
    pub score: Option<f64>,
    #[serde(default)]
    pub description: Option<String>,
}

/// Whether an engine accepts the user's rules, and what is wrong with them otherwise.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RulesValidation {
    pub valid: bool,
    #[serde(default)]
    pub problems: Vec<String>,
}
