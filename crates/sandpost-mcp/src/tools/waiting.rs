//! Waiting for mail that an application is about to send.
use super::{ToolContext, ToolResult, messages::ListedMessage, untrusted_json};
use crate::{error::ToolError, waits::MAXIMUM_CONCURRENT_WAITS};
use sandpost_application::{MessageSummary, QueryOptions};
use sandpost_core::ViewIdentifier;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tokio::{sync::broadcast::error::RecvError, time::Instant};

/// Seconds waited when the caller does not choose.
const DEFAULT_TIMEOUT_SECONDS: u64 = 30;
/// Longest wait. Common clients give up on an HTTP response after sixty seconds.
const MAXIMUM_TIMEOUT_SECONDS: u64 = 50;
/// Most messages returned at once.
const MAXIMUM_ARRIVALS: usize = 10;
/// Pause after which the token and the mail are checked even without a notification.
const RECHECK_INTERVAL: Duration = Duration::from_secs(5);

/// Input of `wait_for_message`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct WaitInput {
    /// `cursor` returned by search_messages before the email was triggered.
    after: u64,
    /// Only a message matching this query.
    query: Option<String>,
    /// Only a message in this view, from list_mailboxes.
    #[schemars(with = "Option<String>")]
    view_id: Option<ViewIdentifier>,
    /// How long to wait, 1 to 50 seconds; 30 by default.
    timeout_seconds: Option<u64>,
}

/// Result of `wait_for_message`.
#[derive(Serialize)]
struct WaitOutput {
    arrived: bool,
    /// Where to wait from next: past the returned messages, or unchanged without any.
    cursor: u64,
    /// Newest first, at most ten.
    messages: Vec<ListedMessage>,
}

/**
 * Find messages past the cursor once everything stored so far is searchable.
 */
async fn arrivals(
    context: &ToolContext,
    input: &WaitInput,
) -> Result<Vec<MessageSummary>, ToolError> {
    context.searchable().await?;
    let mut messages = context
        .access
        .query_messages(QueryOptions {
            view_identifier: input.view_id,
            query: input.query.clone(),
            before: None,
            limit: MAXIMUM_ARRIVALS,
        })
        .await?;
    messages.retain(|message| message.sequence.0 > input.after);
    if !messages.is_empty() {
        // The token may have been revoked while the call was waiting.
        context
            .application
            .authenticate_access_token(&context.caller.secret)
            .await?;
    }
    Ok(messages)
}

/**
 * Return matching mail newer than the cursor, waiting for it when there is none yet.
 */
pub(super) async fn wait_for_message(context: ToolContext, input: WaitInput) -> ToolResult {
    let timeout = input.timeout_seconds.unwrap_or(DEFAULT_TIMEOUT_SECONDS);
    if !(1..=MAXIMUM_TIMEOUT_SECONDS).contains(&timeout) {
        return Err(ToolError::new(format!(
            "timeout_seconds must be between 1 and {MAXIMUM_TIMEOUT_SECONDS}"
        )));
    }
    let _wait = context
        .waits
        .begin(context.caller.principal.token_identifier)
        .ok_or_else(|| {
            ToolError::new(format!(
                "this access token already has {MAXIMUM_CONCURRENT_WAITS} calls waiting"
            ))
        })?;
    let deadline = Instant::now() + Duration::from_secs(timeout);
    // Subscribing before the first query leaves no gap in which a message could be missed.
    let mut events = context.application.subscribe();
    let mut messages = arrivals(&context, &input).await?;
    while messages.is_empty() {
        let recheck = (Instant::now() + RECHECK_INTERVAL).min(deadline);
        // A lagged subscription only means that several messages arrived: the query finds them.
        // Without a publisher left, the pause alone paces the loop.
        if let Ok(Err(RecvError::Closed)) = tokio::time::timeout_at(recheck, events.recv()).await {
            tokio::time::sleep_until(recheck).await;
        }
        // One query answers for every message announced so far.
        events = events.resubscribe();
        context
            .application
            .authenticate_access_token(&context.caller.secret)
            .await?;
        messages = arrivals(&context, &input).await?;
        if Instant::now() >= deadline {
            break;
        }
    }
    untrusted_json(WaitOutput {
        arrived: !messages.is_empty(),
        cursor: messages
            .first()
            .map_or(input.after, |message| message.sequence.0),
        messages: messages.into_iter().map(ListedMessage::from).collect(),
    })
}
