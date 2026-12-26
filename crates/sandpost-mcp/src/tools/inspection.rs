//! Who the caller is, and quality checks of a message.
use super::{NoInput, ToolContext, ToolResult, json, untrusted_json};
use crate::{error::ToolError, waits::MAXIMUM_CONCURRENT_WAITS};
use sandpost_application::{CompatibilityReport, SupportLevel};
use sandpost_core::{AccessTokenPermission, GlobalRole, MessageIdentifier};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::time::Instant;

/// Longest time a link check is waited for before its partial state is returned.
const LINK_CHECK_WAIT: Duration = Duration::from_secs(45);
/// Pause between looks at a running link check.
const LINK_CHECK_INTERVAL: Duration = Duration::from_millis(250);
/// Examples of each HTML feature that are returned.
const FEATURE_EXAMPLES: usize = 3;

/// Result of `get_context`.
#[derive(Serialize)]
struct ContextOutput {
    user_name: String,
    user_email: String,
    role: GlobalRole,
    /// What the token may do now.
    permission: AccessTokenPermission,
    sandpost_version: &'static str,
    /// Unix seconds, UTC.
    current_time: u64,
}

/**
 * Describe the token's owner and current permission.
 */
pub(super) async fn get_context(context: ToolContext, _input: NoInput) -> ToolResult {
    let principal = context.caller.principal;
    json(&ContextOutput {
        user_name: principal.user.name,
        user_email: principal.user.email,
        role: principal.user.role,
        permission: principal.permission,
        sandpost_version: env!("CARGO_PKG_VERSION"),
        current_time: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_secs()),
    })
}

/// Input of `check_message_html`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct HtmlInput {
    #[schemars(with = "String")]
    message_id: MessageIdentifier,
    /// Name every known client instead of only the most used ones.
    #[serde(default)]
    all_clients: bool,
}

/// One HTML or CSS feature that some clients do not fully support.
#[derive(Serialize)]
struct FeatureOutput {
    title: String,
    url: String,
    occurrences: usize,
    examples: Vec<String>,
    /// Percentage points of clients without full support, weighted by use in the message.
    impact: f64,
    /// Whether clients without support only lose an enhancement.
    graceful: bool,
    unsupported_by: Vec<String>,
    partially_supported_by: Vec<String>,
}

/// Result of `check_message_html`.
#[derive(Serialize)]
struct HtmlOutput {
    html_present: bool,
    external_stylesheets: usize,
    /// Client counts by how they render the message.
    clients: ClientCounts,
    /// Only features with incomplete support among the named clients, most important first.
    problems: Vec<FeatureOutput>,
    data_source: String,
    data_updated: String,
}

/// How many known clients render the message in each way.
#[derive(Serialize)]
struct ClientCounts {
    total: usize,
    identical: usize,
    with_differences: usize,
    with_problems: usize,
    untested: usize,
}

/**
 * Reduce a report to the features that need attention and the clients they affect.
 */
fn summarize(report: CompatibilityReport, all_clients: bool) -> HtmlOutput {
    let names: HashMap<_, _> = report
        .clients
        .into_iter()
        .filter(|client| all_clients || client.main)
        .map(|client| {
            (
                client.id,
                format!("{} ({})", client.family_name, client.platform_name),
            )
        })
        .collect();
    let problems = report
        .features
        .into_iter()
        .filter(|feature| feature.scored)
        .filter_map(|feature| {
            let affected = |level| {
                feature
                    .support
                    .iter()
                    .filter(|support| support.latest && support.support == level)
                    .filter_map(|support| names.get(&support.client).cloned())
                    .collect::<Vec<_>>()
            };
            let unsupported_by = affected(SupportLevel::No);
            let partially_supported_by = affected(SupportLevel::Partial);
            (!unsupported_by.is_empty() || !partially_supported_by.is_empty()).then(|| {
                FeatureOutput {
                    title: feature.title.clone(),
                    url: feature.url.clone(),
                    occurrences: feature.occurrences,
                    examples: feature
                        .examples
                        .iter()
                        .take(FEATURE_EXAMPLES)
                        .cloned()
                        .collect(),
                    impact: feature.impact,
                    graceful: feature.graceful,
                    unsupported_by,
                    partially_supported_by,
                }
            })
        })
        .collect();
    HtmlOutput {
        html_present: report.html_present,
        external_stylesheets: report.external_stylesheets,
        clients: ClientCounts {
            total: report.summary.clients,
            identical: report.summary.identical,
            with_differences: report.summary.with_differences,
            with_problems: report.summary.with_problems,
            untested: report.summary.untested,
        },
        problems,
        data_source: report.data.source,
        data_updated: report.data.updated,
    }
}

/**
 * Check a message's HTML against what email clients support.
 */
pub(super) async fn check_message_html(context: ToolContext, input: HtmlInput) -> ToolResult {
    let report = context.access.check_message_html(input.message_id).await?;
    untrusted_json(summarize(report, input.all_clients))
}

/// Input of `check_message_links`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct LinksInput {
    #[schemars(with = "String")]
    message_id: MessageIdentifier,
}

/**
 * Check a message's links and return the finished results, or the running state after a while.
 */
pub(super) async fn check_message_links(context: ToolContext, input: LinksInput) -> ToolResult {
    let _wait = context
        .waits
        .begin(context.caller.principal.token_identifier)
        .ok_or_else(|| {
            ToolError::new(format!(
                "this access token already has {MAXIMUM_CONCURRENT_WAITS} calls waiting"
            ))
        })?;
    let deadline = Instant::now() + LINK_CHECK_WAIT;
    let mut report = context.access.start_link_check(input.message_id).await?;
    while report.running && Instant::now() < deadline {
        tokio::time::sleep(LINK_CHECK_INTERVAL).await;
        report = context.access.get_link_check(input.message_id).await?;
    }
    // The token may have been revoked while the call was waiting.
    context
        .application
        .authenticate_access_token(&context.caller.secret)
        .await?;
    untrusted_json(report)
}
