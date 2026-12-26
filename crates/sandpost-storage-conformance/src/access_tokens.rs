//! Personal access token conformance checks.
use sandpost_core::{AccessTokenIdentifier, AccessTokenPermission, GlobalRole, UserIdentifier};
use sandpost_storage::{NewAccessToken, Storage, StorageError};

use crate::ConformanceFailure;
use crate::support::{
    failure, new_user, unique_email, unique_token, unwrap_storage, verify, verify_equal,
};

const CHECK: &str = "access_tokens";

/**
 * Build a token request with a process-unique digest.
 */
fn new_token(owner: UserIdentifier, name: &str, created_at: i64) -> NewAccessToken {
    NewAccessToken {
        owner_identifier: owner,
        name: name.to_owned(),
        permission: AccessTokenPermission::Read,
        token_hash: format!("digest-{}-{}", std::process::id(), unique_token()),
        verified_password_hash: "verified-hash".to_owned(),
        created_at,
        expires_at: None,
    }
}

/**
 * Verify token ownership, lookup by digest, use recording, revocation and removal with the owner.
 */
pub async fn access_tokens(storage: &dyn Storage) -> Result<(), ConformanceFailure> {
    let owner = unwrap_storage(
        CHECK,
        "create owner",
        storage
            .create_user(&new_user(GlobalRole::Member, &unique_email("token-owner")))
            .await,
    )?
    .identifier;
    let other = unwrap_storage(
        CHECK,
        "create other user",
        storage
            .create_user(&new_user(GlobalRole::Member, &unique_email("token-other")))
            .await,
    )?
    .identifier;
    let older = new_token(owner, "older", 100);
    let newer = NewAccessToken {
        permission: AccessTokenPermission::Organize,
        expires_at: Some(5_000),
        ..new_token(owner, "newer", 200)
    };
    let older_token = unwrap_storage(
        CHECK,
        "create older",
        storage.create_access_token(&older).await,
    )?;
    let newer_token = unwrap_storage(
        CHECK,
        "create newer",
        storage.create_access_token(&newer).await,
    )?;
    verify_equal(
        CHECK,
        "tokens newest first",
        unwrap_storage(CHECK, "list", storage.list_access_tokens(owner).await)?,
        vec![newer_token.clone(), older_token.clone()],
    )?;
    verify(
        CHECK,
        unwrap_storage(CHECK, "list other", storage.list_access_tokens(other).await)?.is_empty(),
        "another user's tokens must not be listed",
    )?;

    let credential = unwrap_storage(
        CHECK,
        "load by digest",
        storage.get_access_token_credential(&newer.token_hash).await,
    )?
    .ok_or_else(|| failure(CHECK, "the created token was not found by its digest"))?;
    verify_equal(CHECK, "loaded token", credential.access_token, newer_token)?;
    verify_equal(
        CHECK,
        "password binding",
        credential.verified_password_hash,
        "verified-hash".to_owned(),
    )?;
    verify(
        CHECK,
        unwrap_storage(
            CHECK,
            "load unknown",
            storage.get_access_token_credential("unknown-digest").await,
        )?
        .is_none(),
        "an unknown digest must not match",
    )?;

    let duplicate = storage.create_access_token(&newer).await;
    verify(
        CHECK,
        matches!(duplicate, Err(StorageError::ConstraintViolation(_))),
        format!("a duplicate digest must be a constraint violation, got {duplicate:?}"),
    )?;
    let orphan = storage
        .create_access_token(&new_token(UserIdentifier::new(), "orphan", 1))
        .await;
    verify(
        CHECK,
        matches!(orphan, Err(StorageError::ConstraintViolation(_))),
        format!("an unknown owner must be a constraint violation, got {orphan:?}"),
    )?;

    for used_at in [1_000, 2_000, 1_500] {
        unwrap_storage(
            CHECK,
            "record use",
            storage
                .record_access_token_use(older_token.identifier, used_at)
                .await,
        )?;
    }
    unwrap_storage(
        CHECK,
        "record unknown use",
        storage
            .record_access_token_use(AccessTokenIdentifier::new(), 1)
            .await,
    )?;
    let used = unwrap_storage(CHECK, "list used", storage.list_access_tokens(owner).await)?
        .into_iter()
        .find(|token| token.identifier == older_token.identifier)
        .and_then(|token| token.last_used_at);
    verify_equal(CHECK, "last use never decreases", used, Some(2_000))?;

    verify(
        CHECK,
        !unwrap_storage(
            CHECK,
            "delete as another user",
            storage
                .delete_access_token(other, older_token.identifier)
                .await,
        )?,
        "another user must not delete the token",
    )?;
    verify(
        CHECK,
        unwrap_storage(
            CHECK,
            "delete",
            storage
                .delete_access_token(owner, older_token.identifier)
                .await,
        )?,
        "the owner must delete the token",
    )?;
    verify(
        CHECK,
        unwrap_storage(
            CHECK,
            "load deleted",
            storage.get_access_token_credential(&older.token_hash).await,
        )?
        .is_none(),
        "a deleted token must not be found",
    )?;

    let kept = new_token(other, "kept", 1);
    unwrap_storage(
        CHECK,
        "create kept",
        storage.create_access_token(&kept).await,
    )?;
    unwrap_storage(
        CHECK,
        "delete every token",
        storage.delete_user_access_tokens(owner).await,
    )?;
    verify(
        CHECK,
        unwrap_storage(
            CHECK,
            "list emptied",
            storage.list_access_tokens(owner).await,
        )?
        .is_empty(),
        "every token of the user must be deleted",
    )?;
    verify_equal(
        CHECK,
        "other user's tokens after bulk deletion",
        unwrap_storage(CHECK, "list kept", storage.list_access_tokens(other).await)?.len(),
        1,
    )?;
    for user in [owner, other] {
        unwrap_storage(CHECK, "delete user", storage.delete_user(user).await)?;
    }
    verify(
        CHECK,
        unwrap_storage(
            CHECK,
            "load after user deletion",
            storage.get_access_token_credential(&kept.token_hash).await,
        )?
        .is_none(),
        "deleting a user must delete their tokens",
    )
}
