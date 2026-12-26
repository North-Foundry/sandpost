//! Access token issuance, authentication, narrowing and revocation.
use super::*;
use crate::{Instance, LoginRequest, MessageEvent, SetupRequest, UpdateAccount};
use sandpost_core::{MailAccess, UserIdentifier};
use sandpost_storage::Storage;
use sandpost_storage_sqlite::SqliteStorage;
use std::sync::Arc;
use tokio::sync::broadcast;

/// An initialized application with its Owner and one further user of a chosen role.
struct Fixture {
    application: Application,
    storage: Arc<dyn Storage>,
    owner: SessionUser,
    user: SessionUser,
    directory: std::path::PathBuf,
}

impl Drop for Fixture {
    /**
     * Remove the instance metadata written by setup.
     */
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.directory);
    }
}

/**
 * Set up an instance and create a user with the given role.
 */
async fn fixture(role: GlobalRole) -> Fixture {
    let storage: Arc<dyn Storage> = Arc::new(SqliteStorage::memory().await.unwrap());
    let directory =
        std::env::temp_dir().join(format!("sandpost-access-tokens-{}", UserIdentifier::new()));
    let instance = Instance::open(storage.clone(), directory.clone())
        .await
        .unwrap();
    let bootstrap_secret = instance.bootstrap_secret_for_startup().unwrap().unwrap();
    instance
        .setup(SetupRequest {
            bootstrap_secret,
            name: "Owner".into(),
            email: "owner@example.test".into(),
            password: "owner password".into(),
        })
        .await
        .unwrap();
    let owner = instance
        .login(LoginRequest {
            email: "owner@example.test".into(),
            password: "owner password".into(),
            remember_me: false,
        })
        .await
        .unwrap()
        .user;
    let (events, _) = broadcast::channel::<MessageEvent>(4);
    let application = Application::with_instance(storage.clone(), events, instance)
        .await
        .unwrap();
    let created = application
        .authorized(&owner)
        .create_user(crate::NewAccount {
            name: "User".into(),
            email: "user@example.test".into(),
            password: "user password".into(),
            global_role: role,
            mail_access: MailAccess::All,
            personal_filter: None,
        })
        .await
        .unwrap();
    let user = session_user(storage.get_user(created.identifier).await.unwrap().unwrap());
    Fixture {
        application,
        storage,
        owner,
        user,
        directory,
    }
}

/**
 * Build a token request without expiry.
 */
fn request(permission: AccessTokenPermission) -> NewAccessTokenRequest {
    NewAccessTokenRequest {
        name: "Agent".into(),
        permission,
        expires_in_days: None,
    }
}

/**
 * Return no changes to a user, to be combined with the one under test.
 */
fn no_changes() -> UpdateAccount {
    UpdateAccount {
        name: None,
        password: None,
        global_role: None,
        mail_access: None,
        personal_filter: None,
    }
}

/**
 * An issued secret authenticates its owner, is never stored, and records its use.
 */
#[tokio::test]
async fn issued_tokens_authenticate_their_owner() {
    let fixture = fixture(GlobalRole::Member).await;
    let access = fixture.application.authorized(&fixture.user);
    let issued = access
        .create_access_token(request(AccessTokenPermission::Organize))
        .await
        .unwrap();
    assert!(issued.secret.starts_with("SANDPOST-"));
    let principal = fixture
        .application
        .authenticate_access_token(&issued.secret)
        .await
        .unwrap();
    assert_eq!(principal.user.id, fixture.user.id);
    assert_eq!(principal.permission, AccessTokenPermission::Organize);
    assert_eq!(principal.token_identifier, issued.access_token.identifier);
    let listed = access.list_access_tokens().await.unwrap();
    assert!(listed[0].last_used_at.is_some());
    assert!(
        fixture
            .storage
            .get_access_token_credential(&issued.secret)
            .await
            .unwrap()
            .is_none(),
        "the clear secret must not be the storage key"
    );
}

/**
 * Unknown, empty, oversized and session secrets are refused, and tokens are not sessions.
 */
#[tokio::test]
async fn tokens_and_sessions_are_not_interchangeable() {
    let fixture = fixture(GlobalRole::Member).await;
    let session = fixture
        .application
        .instance()
        .login(LoginRequest {
            email: "user@example.test".into(),
            password: "user password".into(),
            remember_me: true,
        })
        .await
        .unwrap();
    for secret in ["", "SANDPOST-unknown", &"x".repeat(4096), &session.token] {
        assert!(matches!(
            fixture.application.authenticate_access_token(secret).await,
            Err(InstanceError::Authentication)
        ));
    }
    let issued = fixture
        .application
        .authorized(&fixture.user)
        .create_access_token(request(AccessTokenPermission::Read))
        .await
        .unwrap();
    assert!(
        fixture
            .application
            .instance()
            .session(&issued.secret)
            .await
            .is_err()
    );
}

/**
 * A token stops working at its expiry, which is validated when it is created.
 */
#[tokio::test]
async fn tokens_expire() {
    let fixture = fixture(GlobalRole::Member).await;
    let access = fixture.application.authorized(&fixture.user);
    for days in [0, MAXIMUM_EXPIRY_DAYS + 1] {
        assert!(matches!(
            access
                .create_access_token(NewAccessTokenRequest {
                    expires_in_days: Some(days),
                    ..request(AccessTokenPermission::Read)
                })
                .await,
            Err(ApplicationError::InvalidInput(_))
        ));
    }
    let issued = access
        .create_access_token(NewAccessTokenRequest {
            expires_in_days: Some(30),
            ..request(AccessTokenPermission::Read)
        })
        .await
        .unwrap();
    let token = &issued.access_token;
    assert_eq!(token.expires_at, Some(token.created_at + 30 * 86_400));
    let password_hash = fixture
        .storage
        .get_user(fixture.user.id)
        .await
        .unwrap()
        .unwrap()
        .password_hash;
    for (secret, expires_at, valid) in [
        ("past", current_unix_seconds() - 1, false),
        ("now", current_unix_seconds(), false),
        ("future", current_unix_seconds() + 3600, true),
    ] {
        fixture
            .storage
            .create_access_token(&NewAccessToken {
                owner_identifier: fixture.user.id,
                name: secret.into(),
                permission: AccessTokenPermission::Read,
                token_hash: token_fingerprint(secret),
                verified_password_hash: password_hash.clone(),
                created_at: 0,
                expires_at: Some(expires_at),
            })
            .await
            .unwrap();
        assert_eq!(
            fixture
                .application
                .authenticate_access_token(secret)
                .await
                .is_ok(),
            valid,
            "{secret}"
        );
    }
}

/**
 * Changing the password or deleting the user revokes tokens; other changes keep them and a
 * demotion narrows them at once.
 */
#[tokio::test]
async fn account_changes_narrow_or_revoke_tokens() {
    let fixture = fixture(GlobalRole::Member).await;
    let access = fixture.application.authorized(&fixture.user);
    let owner = fixture.application.authorized(&fixture.owner);
    let issued = access
        .create_access_token(request(AccessTokenPermission::Organize))
        .await
        .unwrap();
    owner
        .update_user(
            fixture.user.id,
            UpdateAccount {
                name: Some("Renamed".into()),
                global_role: Some(GlobalRole::Viewer),
                ..no_changes()
            },
        )
        .await
        .unwrap();
    let principal = fixture
        .application
        .authenticate_access_token(&issued.secret)
        .await
        .unwrap();
    assert_eq!(principal.permission, AccessTokenPermission::Read);
    owner
        .update_user(
            fixture.user.id,
            UpdateAccount {
                password: Some("another password".into()),
                ..no_changes()
            },
        )
        .await
        .unwrap();
    assert!(
        fixture
            .application
            .authenticate_access_token(&issued.secret)
            .await
            .is_err()
    );
    assert!(access.list_access_tokens().await.unwrap().is_empty());
    let replacement = access
        .create_access_token(request(AccessTokenPermission::Read))
        .await
        .unwrap();
    owner.delete_user(fixture.user.id).await.unwrap();
    assert!(
        fixture
            .application
            .authenticate_access_token(&replacement.secret)
            .await
            .is_err()
    );
}

/**
 * Tokens belong to one user: nobody else lists or deletes them, Owners included.
 */
#[tokio::test]
async fn tokens_are_private_to_their_owner() {
    let fixture = fixture(GlobalRole::Member).await;
    let access = fixture.application.authorized(&fixture.user);
    let owner = fixture.application.authorized(&fixture.owner);
    let issued = access
        .create_access_token(request(AccessTokenPermission::Read))
        .await
        .unwrap();
    let identifier = issued.access_token.identifier;
    assert!(owner.list_access_tokens().await.unwrap().is_empty());
    assert!(matches!(
        owner.delete_access_token(identifier).await,
        Err(ApplicationError::NotFound)
    ));
    access.delete_access_token(identifier).await.unwrap();
    assert!(
        fixture
            .application
            .authenticate_access_token(&issued.secret)
            .await
            .is_err()
    );
}

/**
 * Viewers may only create tokens that read, and every user has a bounded number of tokens.
 */
#[tokio::test]
async fn creation_respects_roles_and_limits() {
    let fixture = fixture(GlobalRole::Viewer).await;
    let access = fixture.application.authorized(&fixture.user);
    assert!(matches!(
        access
            .create_access_token(request(AccessTokenPermission::Organize))
            .await,
        Err(ApplicationError::Forbidden)
    ));
    for _ in 0..MAXIMUM_ACCESS_TOKENS_PER_USER {
        access
            .create_access_token(request(AccessTokenPermission::Read))
            .await
            .unwrap();
    }
    assert!(matches!(
        access
            .create_access_token(request(AccessTokenPermission::Read))
            .await,
        Err(ApplicationError::InvalidInput(_))
    ));
}

/**
 * The endpoint is reported as disabled until the runtime publishes it.
 */
#[tokio::test]
async fn the_endpoint_is_described_once_published() {
    let fixture = fixture(GlobalRole::Viewer).await;
    let access = fixture.application.authorized(&fixture.user);
    assert_eq!(
        access.mcp_server().await.unwrap(),
        McpServerDetails::default()
    );
    let published = McpServerDetails {
        enabled: true,
        url: Some("https://mail.example.test/mcp".into()),
        public: true,
    };
    fixture.application.set_mcp_server(published.clone());
    assert_eq!(access.mcp_server().await.unwrap(), published);
}
