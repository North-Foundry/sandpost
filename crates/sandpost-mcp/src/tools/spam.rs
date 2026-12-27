//! Spam checks of a message, and the engines behind them. Everything here is for Owners.
use super::{NoInput, ToolContext, ToolResult, json, untrusted_json};
use crate::{error::ToolError, waits::MAXIMUM_CONCURRENT_WAITS};
use sandpost_application::{
    ActiveSpamEngine, ApplicationError, ScoreDescriptor, SpamCheck, SpamEngineDetails,
    SpamEngineInstallation, SpamEngineRequest, SpamReport,
};
use sandpost_core::MessageIdentifier;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tokio::{task::JoinSet, time::Instant};

/// Longest time an installation is waited for before its progress is returned.
const INSTALLATION_WAIT: Duration = Duration::from_secs(45);
/// Pause between looks at a running installation.
const INSTALLATION_INTERVAL: Duration = Duration::from_millis(250);

/// Input of `check_message_spam`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct SpamInput {
    #[schemars(with = "String")]
    message_id: MessageIdentifier,
}

/// One engine's answer, or why it has none.
#[derive(Serialize)]
struct SpamEngineOutput {
    #[serde(flatten)]
    engine: ActiveSpamEngine,
    #[serde(flatten)]
    outcome: SpamOutcome,
}

/// What came of a check. The error is short: the reason, which may name local paths, is in the log.
#[derive(Serialize)]
#[serde(untagged)]
enum SpamOutcome {
    Checked(Box<SpamOutput>),
    Failed { error: &'static str },
}

/// An engine's report and how to read it.
#[derive(Serialize)]
struct SpamOutput {
    /// Whether the installation's own rules took part.
    custom_rules: bool,
    /// Whether the rules that come with the engine took part.
    default_rules: bool,
    scale: ScoreDescriptor,
    #[serde(flatten)]
    report: SpamReport,
}

impl From<SpamCheck> for SpamOutput {
    /**
     * Keep the report and what is needed to read it.
     */
    fn from(check: SpamCheck) -> Self {
        Self {
            custom_rules: check.engine.custom_rules,
            default_rules: check.engine.default_rules,
            scale: check.engine.score,
            report: check.report,
        }
    }
}

/// Result of `check_message_spam`.
#[derive(Serialize)]
struct SpamChecksOutput {
    engines: Vec<SpamEngineOutput>,
}

/**
 * Check a message with every enabled spam engine at the same time. One that fails does not hide the
 * others.
 */
pub(super) async fn check_message_spam(context: ToolContext, input: SpamInput) -> ToolResult {
    let found = context
        .access
        .message_spam_engines(input.message_id)
        .await?;
    // Dropped with a cancelled call, the set stops the checks that are still running.
    let mut checks = JoinSet::new();
    for (position, engine) in found.into_iter().enumerate() {
        let access = context.access.clone();
        checks.spawn(async move {
            let result = access
                .check_message_spam(input.message_id, &engine.identifier)
                .await;
            (position, engine, result)
        });
    }
    let mut engines = Vec::with_capacity(checks.len());
    while let Some(check) = checks.join_next().await {
        let (position, engine, result) = check.map_err(ApplicationError::Worker)?;
        let outcome = match result {
            Ok(check) => SpamOutcome::Checked(Box::new(check.into())),
            Err(ApplicationError::SpamCheck(_)) => SpamOutcome::Failed {
                error: "this engine could not check the message; try again",
            },
            Err(error) => return Err(error.into()),
        };
        engines.push((position, SpamEngineOutput { engine, outcome }));
    }
    engines.sort_by_key(|(position, _)| *position);
    let engines = engines.into_iter().map(|(_, engine)| engine).collect();
    untrusted_json(SpamChecksOutput { engines })
}

/// Result of `list_spam_engines`.
#[derive(Serialize)]
struct SpamEnginesOutput {
    engines: Vec<SpamEngineDetails>,
}

/**
 * List every engine with its versions, state and rule folders.
 */
pub(super) async fn list_spam_engines(context: ToolContext, _input: NoInput) -> ToolResult {
    let engines = context.access.list_spam_engines().await?;
    json(&SpamEnginesOutput { engines })
}

/// One version of an engine, input of `install_spam_engine` and `remove_spam_engine`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct SpamVersionInput {
    /// `id` in list_spam_engines, such as `spamassassin`.
    engine: String,
    /// One of its `versions`, such as `4.0.3`.
    version: String,
}

/**
 * Return an engine of the installation.
 */
async fn find_engine(context: &ToolContext, engine: &str) -> Result<SpamEngineDetails, ToolError> {
    context
        .access
        .list_spam_engines()
        .await?
        .into_iter()
        .find(|details| details.identifier == engine)
        .ok_or_else(|| ToolError::new("spam engine not found; see list_spam_engines"))
}

/**
 * Tell an unknown engine or version apart from other failures.
 */
fn explain(error: ApplicationError) -> ToolError {
    match error {
        ApplicationError::NotFound => {
            ToolError::new("spam engine or version not found; see list_spam_engines")
        }
        ApplicationError::Conflict => {
            ToolError::new("this version is being installed; try again when it has finished")
        }
        error => error.into(),
    }
}

/**
 * Download a version and return the engine once it is ready, or its progress after a while.
 */
pub(super) async fn install_spam_engine(
    context: ToolContext,
    input: SpamVersionInput,
) -> ToolResult {
    let _wait = context
        .waits
        .begin(context.caller.principal.token_identifier)
        .ok_or_else(|| {
            ToolError::new(format!(
                "this access token already has {MAXIMUM_CONCURRENT_WAITS} calls waiting"
            ))
        })?;
    let deadline = Instant::now() + INSTALLATION_WAIT;
    let mut details = context
        .access
        .install_spam_engine(&input.engine, &input.version)
        .await
        .map_err(explain)?;
    loop {
        let installation = details
            .versions
            .iter()
            .find(|version| version.version == input.version)
            .and_then(|version| version.installation.as_ref());
        match installation {
            Some(SpamEngineInstallation::Failed { reason }) => {
                return Err(ToolError::new(format!(
                    "the installation failed ({reason}); nothing was changed"
                )));
            }
            Some(_) if Instant::now() < deadline => {
                tokio::time::sleep(INSTALLATION_INTERVAL).await;
                details = find_engine(&context, &input.engine).await?;
            }
            _ => break,
        }
    }
    // The token may have been revoked while the call was waiting.
    context
        .application
        .authenticate_access_token(&context.caller.secret)
        .await?;
    json(&details)
}

/// Input of `configure_spam_engine`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct SpamSettingsInput {
    /// `id` in list_spam_engines, such as `spamassassin`.
    engine: String,
    /// Whether the engine checks messages.
    enabled: Option<bool>,
    /// The downloaded version to use.
    version: Option<String>,
    /// Whether the rules that come with the engine count, beside the user's own.
    default_rules: Option<bool>,
}

/**
 * Change the given settings of an engine and keep the others.
 */
pub(super) async fn configure_spam_engine(
    context: ToolContext,
    input: SpamSettingsInput,
) -> ToolResult {
    let current = find_engine(&context, &input.engine).await?;
    let request = SpamEngineRequest {
        enabled: input.enabled.unwrap_or(current.enabled),
        default_rules: input.default_rules.unwrap_or(current.default_rules),
        version: input.version,
    };
    let details = context
        .access
        .update_spam_engine(&input.engine, request)
        .await
        .map_err(explain)?;
    json(&details)
}

/**
 * Delete one downloaded version.
 */
pub(super) async fn remove_spam_engine(
    context: ToolContext,
    input: SpamVersionInput,
) -> ToolResult {
    let details = context
        .access
        .remove_spam_engine_version(&input.engine, &input.version)
        .await
        .map_err(explain)?;
    json(&details)
}
