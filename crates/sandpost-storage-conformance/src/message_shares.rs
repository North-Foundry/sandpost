//! Public message link conformance checks.
use sandpost_core::{GlobalRole, MessageIdentifier, MessageShareIdentifier, UserIdentifier};
use sandpost_storage::{FilterExpression, NewMessageShare, Storage, StorageError};

use crate::ConformanceFailure;
use crate::support::{
    create_user, mailbox, simple_message, unique_email, unique_token, unwrap_storage, verify,
    verify_equal,
};

const CHECK: &str = "message_shares";

/**
 * Build a share request with a process-unique token.
 */
fn new_share(
    message: MessageIdentifier,
    owner: UserIdentifier,
    created_at: i64,
) -> NewMessageShare {
    NewMessageShare {
        token: format!("share-{}-{}", std::process::id(), unique_token()),
        message_identifier: message,
        owner_identifier: owner,
        created_at,
    }
}

/**
 * Delete a message from the mail of every existing user.
 */
async fn delete_for_everyone(
    storage: &dyn Storage,
    message: MessageIdentifier,
) -> Result<(), ConformanceFailure> {
    for user in unwrap_storage(CHECK, "list users", storage.list_users().await)? {
        unwrap_storage(
            CHECK,
            "delete for a user",
            storage
                .delete_user_messages(user.identifier, Some(&[message]), &FilterExpression::True)
                .await,
        )?;
    }
    Ok(())
}

/**
 * Report whether the physical message still exists.
 */
async fn message_exists(
    storage: &dyn Storage,
    message: MessageIdentifier,
) -> Result<bool, ConformanceFailure> {
    Ok(unwrap_storage(CHECK, "get message", storage.get_message(message).await)?.is_some())
}

/**
 * Verify one link per user and message, lookup and listing, retention of shared mail until the last
 * link is gone, invisibility of deleted mail to later users, and removal with the owner.
 */
pub async fn message_shares(storage: &dyn Storage) -> Result<(), ConformanceFailure> {
    let owner = create_user(storage, CHECK, GlobalRole::Member, &unique_email("sharer")).await?;
    let other = create_user(storage, CHECK, GlobalRole::Member, &unique_email("other")).await?;
    let mut message = simple_message("shared");
    message.facts.from = vec![mailbox("sender@example.test")];
    let identifier = message.identifier;
    unwrap_storage(
        CHECK,
        "insert message",
        storage.insert_message(&message).await,
    )?;

    let request = new_share(identifier, owner.identifier, 100);
    let share = unwrap_storage(
        CHECK,
        "create share",
        storage.create_message_share(&request).await,
    )?;
    verify_equal(CHECK, "stored token", &share.token, &request.token)?;
    verify_equal(
        CHECK,
        "sharing again returns the existing link",
        unwrap_storage(
            CHECK,
            "share again",
            storage
                .create_message_share(&new_share(identifier, owner.identifier, 200))
                .await,
        )?,
        share.clone(),
    )?;
    let other_share = unwrap_storage(
        CHECK,
        "share as another user",
        storage
            .create_message_share(&new_share(identifier, other.identifier, 300))
            .await,
    )?;
    for (what, rejected) in [
        (
            "unknown message",
            new_share(MessageIdentifier::new(), owner.identifier, 1),
        ),
        (
            "unknown owner",
            new_share(identifier, UserIdentifier::new(), 1),
        ),
    ] {
        let result = storage.create_message_share(&rejected).await;
        verify(
            CHECK,
            matches!(result, Err(StorageError::ConstraintViolation(_))),
            format!("{what} must be a constraint violation, got {result:?}"),
        )?;
    }

    verify_equal(
        CHECK,
        "share by token",
        unwrap_storage(
            CHECK,
            "get by token",
            storage.get_message_share_by_token(&share.token).await,
        )?,
        Some(share.clone()),
    )?;
    verify_equal(
        CHECK,
        "share by identifier",
        unwrap_storage(
            CHECK,
            "get by identifier",
            storage.get_message_share(share.identifier).await,
        )?,
        Some(share.clone()),
    )?;
    verify_equal(
        CHECK,
        "unknown token",
        unwrap_storage(
            CHECK,
            "get unknown token",
            storage.get_message_share_by_token("unknown").await,
        )?,
        None,
    )?;

    delete_for_everyone(storage, identifier).await?;
    verify(
        CHECK,
        message_exists(storage, identifier).await?,
        "a shared message must survive its deletion by every user",
    )?;
    let own = unwrap_storage(
        CHECK,
        "list own shares",
        storage.list_message_shares(Some(owner.identifier)).await,
    )?;
    verify_equal(CHECK, "own share count", own.len(), 1)?;
    verify_equal(CHECK, "listed share", &own[0].share, &share)?;
    verify_equal(CHECK, "listed owner", &own[0].owner_name, &owner.name)?;
    verify_equal(CHECK, "listed subject", own[0].subject.as_str(), "shared")?;
    verify_equal(CHECK, "listed sender", &own[0].from, &message.facts.from)?;
    verify(
        CHECK,
        own[0].deleted_from_mailbox,
        "the list must say that the owner deleted the message",
    )?;
    verify_equal(
        CHECK,
        "every share, newest first",
        unwrap_storage(
            CHECK,
            "list every share",
            storage.list_message_shares(None).await,
        )?
        .into_iter()
        .map(|summary| summary.share)
        .collect::<Vec<_>>(),
        vec![other_share.clone(), share.clone()],
    )?;

    let newcomer = create_user(
        storage,
        CHECK,
        GlobalRole::Member,
        &unique_email("newcomer"),
    )
    .await?;
    verify(
        CHECK,
        unwrap_storage(
            CHECK,
            "read as a new user",
            storage
                .get_user_message(newcomer.identifier, identifier)
                .await,
        )?
        .is_none(),
        "mail deleted by every user must stay deleted for users created later",
    )?;

    verify(
        CHECK,
        unwrap_storage(
            CHECK,
            "delete share",
            storage.delete_message_share(share.identifier).await,
        )?,
        "an existing share must be deleted",
    )?;
    verify(
        CHECK,
        message_exists(storage, identifier).await?,
        "another share must keep the message",
    )?;
    verify(
        CHECK,
        !unwrap_storage(
            CHECK,
            "delete unknown share",
            storage
                .delete_message_share(MessageShareIdentifier::new())
                .await,
        )?,
        "an unknown share must not be reported as deleted",
    )?;
    unwrap_storage(
        CHECK,
        "delete the last sharing user",
        storage.delete_user(other.identifier).await,
    )?;
    verify(
        CHECK,
        unwrap_storage(
            CHECK,
            "get share of a deleted user",
            storage.get_message_share(other_share.identifier).await,
        )?
        .is_none(),
        "deleting a user must delete their shares",
    )?;
    verify(
        CHECK,
        !message_exists(storage, identifier).await?,
        "deleted mail must be collected with its last share",
    )?;

    let kept = simple_message("shared and kept");
    unwrap_storage(CHECK, "insert kept", storage.insert_message(&kept).await)?;
    let kept_share = unwrap_storage(
        CHECK,
        "share kept",
        storage
            .create_message_share(&new_share(kept.identifier, owner.identifier, 1))
            .await,
    )?;
    unwrap_storage(
        CHECK,
        "revoke kept",
        storage.delete_message_share(kept_share.identifier).await,
    )?;
    verify(
        CHECK,
        message_exists(storage, kept.identifier).await?,
        "revoking a link must not delete mail that users still have",
    )?;
    unwrap_storage(
        CHECK,
        "share kept again",
        storage
            .create_message_share(&new_share(kept.identifier, owner.identifier, 2))
            .await,
    )?;
    unwrap_storage(
        CHECK,
        "delete the physical message",
        storage.delete_message(kept.identifier).await,
    )?;
    verify(
        CHECK,
        unwrap_storage(
            CHECK,
            "list after deletion",
            storage.list_message_shares(None).await,
        )?
        .is_empty(),
        "deleting a message must delete its shares",
    )?;
    for user in [owner, newcomer] {
        unwrap_storage(
            CHECK,
            "delete user",
            storage.delete_user(user.identifier).await,
        )?;
    }
    Ok(())
}
