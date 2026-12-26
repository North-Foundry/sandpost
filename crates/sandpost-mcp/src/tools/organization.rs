//! Folders, views, flags, placement and the Trash.
use super::{NoInput, ToolContext, ToolResult, json};
use crate::error::ToolError;
use sandpost_application::{ImapFlagChange, ImapFlagOperation};
use sandpost_core::{
    ImapFolderIdentifier, ImapMessageFlags, MessageIdentifier, View, ViewIdentifier,
};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// A folder in `list_mailboxes`.
#[derive(Serialize)]
struct FolderOutput {
    id: ImapFolderIdentifier,
    name: String,
}

/// A view in `list_mailboxes` and `save_view`.
#[derive(Serialize)]
struct ViewOutput {
    id: ViewIdentifier,
    name: String,
    query: String,
    /// Whether every user has it, rather than only the token's owner.
    shared: bool,
}

impl From<View> for ViewOutput {
    /**
     * Describe a view by what a program needs to use it.
     */
    fn from(view: View) -> Self {
        Self {
            id: view.identifier,
            name: view.name,
            query: view.filter,
            shared: view.owner_identifier.is_none(),
        }
    }
}

/// Result of `list_mailboxes`.
#[derive(Serialize)]
struct MailboxesOutput {
    folders: Vec<FolderOutput>,
    views: Vec<ViewOutput>,
}

/**
 * List the owner's folders and views.
 */
pub(super) async fn list_mailboxes(context: ToolContext, _input: NoInput) -> ToolResult {
    json(&MailboxesOutput {
        folders: context
            .access
            .list_web_folders()
            .await?
            .into_iter()
            .map(|folder| FolderOutput {
                id: folder.identifier,
                name: folder.name,
            })
            .collect(),
        views: context
            .access
            .list_views()
            .await?
            .into_iter()
            .map(ViewOutput::from)
            .collect(),
    })
}

/// Result of tools that change several messages.
#[derive(Serialize)]
struct ChangedOutput {
    /// Messages that were changed; ones already in that state or not visible are not counted.
    changed: u64,
}

/**
 * Refuse a request that names no message.
 */
fn require_messages(identifiers: &[MessageIdentifier]) -> Result<(), ToolError> {
    if identifiers.is_empty() {
        return Err(ToolError::new("message_ids must name at least one message"));
    }
    Ok(())
}

/// Input of `update_message_flags`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct FlagsInput {
    #[schemars(with = "Vec<String>")]
    message_ids: Vec<MessageIdentifier>,
    /// Mark as seen or unseen; unchanged when omitted.
    seen: Option<bool>,
    /// Mark as flagged or unflagged; unchanged when omitted.
    flagged: Option<bool>,
}

/// Result of `update_message_flags`.
#[derive(Serialize)]
struct FlagsOutput {
    updated: bool,
}

/**
 * Add the flags set to true and remove the ones set to false.
 */
pub(super) async fn update_message_flags(context: ToolContext, input: FlagsInput) -> ToolResult {
    require_messages(&input.message_ids)?;
    if input.seen.is_none() && input.flagged.is_none() {
        return Err(ToolError::new("choose seen, flagged or both"));
    }
    for (operation, wanted) in [
        (ImapFlagOperation::Add, Some(true)),
        (ImapFlagOperation::Remove, Some(false)),
    ] {
        let flags = ImapMessageFlags {
            seen: input.seen == wanted,
            flagged: input.flagged == wanted,
            ..ImapMessageFlags::default()
        };
        if flags.seen || flags.flagged {
            context
                .access
                .set_web_messages_flags(
                    input.message_ids.clone(),
                    ImapFlagChange { operation, flags },
                )
                .await?;
        }
    }
    json(&FlagsOutput { updated: true })
}

/// Input of `move_messages`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct MoveInput {
    #[schemars(with = "Vec<String>")]
    message_ids: Vec<MessageIdentifier>,
    /// Destination from list_mailboxes; the Inbox when omitted.
    #[schemars(with = "Option<String>")]
    folder_id: Option<ImapFolderIdentifier>,
}

/**
 * Move messages to a folder or the Inbox.
 */
pub(super) async fn move_messages(context: ToolContext, input: MoveInput) -> ToolResult {
    require_messages(&input.message_ids)?;
    json(&ChangedOutput {
        changed: context
            .access
            .move_web_messages(input.message_ids, input.folder_id)
            .await?,
    })
}

/// Input of `trash_messages`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct TrashInput {
    #[schemars(with = "Vec<String>")]
    message_ids: Vec<MessageIdentifier>,
}

/**
 * Move messages to the Trash.
 */
pub(super) async fn trash_messages(context: ToolContext, input: TrashInput) -> ToolResult {
    require_messages(&input.message_ids)?;
    json(&ChangedOutput {
        changed: context.access.trash_web_messages(input.message_ids).await?,
    })
}

/// Input of `save_view`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct ViewInput {
    /// View to replace, from list_mailboxes; a new one is created when omitted.
    #[schemars(with = "Option<String>")]
    view_id: Option<ViewIdentifier>,
    name: String,
    /// Query in the syntax of search_messages.
    query: String,
}

/**
 * Create a personal view, or replace one while keeping its owner and icon.
 */
pub(super) async fn save_view(context: ToolContext, input: ViewInput) -> ToolResult {
    let view = match input.view_id {
        Some(identifier) => {
            let existing = context
                .access
                .list_views()
                .await?
                .into_iter()
                .find(|view| view.identifier == identifier)
                .ok_or_else(|| ToolError::new("view not found"))?;
            View {
                name: input.name,
                filter: input.query,
                ..existing
            }
        }
        None => View {
            identifier: ViewIdentifier::new(),
            owner_identifier: Some(context.caller.principal.user.id),
            name: input.name,
            icon: None,
            filter: input.query,
        },
    };
    json(&ViewOutput::from(context.access.save_view(view).await?))
}
