//! Folders, views, flags, placement and the Trash.
use super::{NoInput, ToolContext, ToolResult, json};
use crate::error::ToolError;
use sandpost_application::{ImapFlagChange, ImapFlagOperation, WebFolderRequest};
use sandpost_core::{
    ImapFolderIdentifier, ImapMessageFlags, MessageIdentifier, View, ViewIdentifier, WebFolder,
};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Names of the icons the interface can draw, one per line. Generated from its own list by
/// `apps/frontend/scripts/generate-folder-icons.ts`.
const FOLDER_ICONS: &str = include_str!("folder-icons.txt");

/// The name that takes a chosen icon away.
const DEFAULT_ICON: &str = "default";

/// Result of `list_folder_icons`.
#[derive(Serialize)]
struct IconsOutput {
    icons: Vec<&'static str>,
}

/**
 * List the icon names that folders and views accept.
 */
pub(super) async fn list_folder_icons(_context: ToolContext, _input: NoInput) -> ToolResult {
    json(&IconsOutput {
        icons: std::iter::once(DEFAULT_ICON)
            .chain(FOLDER_ICONS.lines())
            .collect(),
    })
}

/**
 * The icon to store: the current one when none is given, none for the default. A name the interface
 * cannot draw is refused, because it would silently show the default.
 */
fn chosen_icon(
    requested: Option<String>,
    current: Option<String>,
) -> Result<Option<String>, ToolError> {
    match requested {
        None => Ok(current),
        Some(name) if name == DEFAULT_ICON => Ok(None),
        Some(name) if FOLDER_ICONS.lines().any(|icon| icon == name) => Ok(Some(name)),
        Some(_) => Err(ToolError::new(
            "unknown icon; list_folder_icons returns the names to choose from",
        )),
    }
}

/**
 * The value given, else the current one; something new needs it.
 */
fn required(
    requested: Option<String>,
    current: Option<String>,
    field: &str,
) -> Result<String, ToolError> {
    requested
        .or(current)
        .ok_or_else(|| ToolError::new(format!("{field} is required to create one")))
}

/// A folder in `list_mailboxes` and `save_folder`.
#[derive(Serialize)]
struct FolderOutput {
    id: ImapFolderIdentifier,
    name: String,
    /// Absent when the folder has the default icon.
    #[serde(skip_serializing_if = "Option::is_none")]
    icon: Option<String>,
}

impl From<WebFolder> for FolderOutput {
    /**
     * Describe a folder by what a program needs to use it.
     */
    fn from(folder: WebFolder) -> Self {
        Self {
            id: folder.identifier,
            name: folder.name,
            icon: folder.icon,
        }
    }
}

/// A view in `list_mailboxes` and `save_view`.
#[derive(Serialize)]
struct ViewOutput {
    id: ViewIdentifier,
    name: String,
    /// Absent when the view has the default icon.
    #[serde(skip_serializing_if = "Option::is_none")]
    icon: Option<String>,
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
            icon: view.icon,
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
            .map(FolderOutput::from)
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
    /// View to change, from list_mailboxes; a new one is created when omitted.
    #[schemars(with = "Option<String>")]
    view_id: Option<ViewIdentifier>,
    /// Required for a new view.
    name: Option<String>,
    /// Query in the syntax of search_messages; required for a new view.
    query: Option<String>,
    /// Icon name from list_folder_icons, or `default`.
    icon: Option<String>,
}

/**
 * Create a personal view, or change the given fields of one while keeping its owner.
 */
pub(super) async fn save_view(context: ToolContext, input: ViewInput) -> ToolResult {
    let existing = match input.view_id {
        Some(identifier) => Some(
            context
                .access
                .list_views()
                .await?
                .into_iter()
                .find(|view| view.identifier == identifier)
                .ok_or_else(|| ToolError::new("view not found"))?,
        ),
        None => None,
    };
    let (identifier, owner_identifier, name, filter, icon) = match existing {
        Some(view) => (
            view.identifier,
            view.owner_identifier,
            Some(view.name),
            Some(view.filter),
            view.icon,
        ),
        None => (
            ViewIdentifier::new(),
            Some(context.caller.principal.user.id),
            None,
            None,
            None,
        ),
    };
    let view = View {
        identifier,
        owner_identifier,
        name: required(input.name, name, "name")?,
        icon: chosen_icon(input.icon, icon)?,
        filter: required(input.query, filter, "query")?,
    };
    json(&ViewOutput::from(context.access.save_view(view).await?))
}

/// Input of `save_folder`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct FolderInput {
    /// Folder to change, from list_mailboxes; a new one is created when omitted.
    #[schemars(with = "Option<String>")]
    folder_id: Option<ImapFolderIdentifier>,
    /// Required for a new folder.
    name: Option<String>,
    /// Icon name from list_folder_icons, or `default`.
    icon: Option<String>,
}

/**
 * Create a folder, or change the given fields of one while keeping the IMAP accounts that show it.
 */
pub(super) async fn save_folder(context: ToolContext, input: FolderInput) -> ToolResult {
    let folder = match input.folder_id {
        Some(identifier) => {
            let existing = context
                .access
                .list_web_folders()
                .await?
                .into_iter()
                .find(|folder| folder.identifier == identifier)
                .ok_or_else(|| ToolError::new("folder not found"))?;
            let request = WebFolderRequest {
                name: required(input.name, Some(existing.name), "name")?,
                icon: chosen_icon(input.icon, existing.icon)?,
                exposed_accounts: existing.exposed_accounts,
            };
            context
                .access
                .update_web_folder(identifier, request)
                .await?
        }
        None => {
            let request = WebFolderRequest {
                name: required(input.name, None, "name")?,
                icon: chosen_icon(input.icon, None)?,
                exposed_accounts: Vec::new(),
            };
            context.access.create_web_folder(request).await?
        }
    };
    json(&FolderOutput::from(folder))
}
