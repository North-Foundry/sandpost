//! Link creation, public reading, access loss and revocation.
use super::*;
use crate::{Instance, MessageEvent, SessionUser, UpdateAccount, instance::session_user};
use sandpost_core::{GlobalRole, MailAccess, MessageFacts, Scope, ScopeIdentifier};
use sandpost_storage::{NewUser, Storage};
use sandpost_storage_sqlite::SqliteStorage;
use std::sync::Arc;
use tokio::sync::broadcast;

/// An application that shares messages, with an Owner and one stored message.
struct Fixture {
    application: Application,
    storage: Arc<dyn Storage>,
    owner: SessionUser,
    message: MessageIdentifier,
}

impl Fixture {
    /**
     * Create a user with a role and mail access.
     */
    async fn user(&self, name: &str, role: GlobalRole, access: MailAccess) -> SessionUser {
        create_user(&self.storage, name, role, access).await
    }

    /**
     * Save a root scope selecting mail by subject and assign it to a user.
     */
    async fn assign(&self, user: &SessionUser, subject: &str) -> Scope {
        let owner = self.application.authorized(&self.owner);
        let scope = owner.save_scope(scope(subject)).await.unwrap();
        owner.assign_scope(user.id, scope.identifier).await.unwrap();
        scope
    }

    /**
     * Report whether a link still opens.
     */
    async fn opens(&self, token: &str) -> bool {
        match self.application.shared_message(token).await {
            Ok(detail) => {
                assert_eq!(detail.identifier, self.message);
                true
            }
            Err(ApplicationError::NotFound) => false,
            Err(error) => panic!("unexpected failure: {error}"),
        }
    }
}

/**
 * Store a user directly and return its session identity.
 */
async fn create_user(
    storage: &Arc<dyn Storage>,
    name: &str,
    role: GlobalRole,
    access: MailAccess,
) -> SessionUser {
    session_user(
        storage
            .create_user(&NewUser {
                name: name.into(),
                email: format!("{name}@example.test"),
                password_hash: "hash".into(),
                global_role: role,
                mail_access: access,
                personal_filter: None,
            })
            .await
            .unwrap(),
    )
}

/**
 * Build a root scope that selects mail by subject.
 */
fn scope(subject: &str) -> Scope {
    Scope {
        identifier: ScopeIdentifier::new(),
        parent: None,
        name: subject.into(),
        description: None,
        filter: format!("subject contains \"{subject}\""),
        position: 0,
        policy_version: 1,
    }
}

/**
 * Build an application that shares messages and stores one with the subject "order".
 */
async fn fixture() -> Fixture {
    let storage: Arc<dyn Storage> = Arc::new(SqliteStorage::memory().await.unwrap());
    let owner = create_user(&storage, "owner", GlobalRole::Owner, MailAccess::All).await;
    let message = Message {
        identifier: MessageIdentifier::new(),
        facts: MessageFacts {
            subject: "order".into(),
            text: "body".into(),
            ..MessageFacts::default()
        },
        raw_message: b"Subject: order\r\n\r\nbody".to_vec(),
        attachments: Vec::new(),
    };
    storage.insert_message(&message).await.unwrap();
    let (events, _) = broadcast::channel::<MessageEvent>(4);
    let application =
        Application::with_instance(storage.clone(), events, Instance::locked(storage.clone()))
            .await
            .unwrap();
    application.set_message_sharing(MessageSharingDetails {
        enabled: true,
        public_url: None,
    });
    Fixture {
        application,
        storage,
        owner,
        message: message.identifier,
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
 * A link opens without an account, stays the same when shared again, and changes after revocation.
 */
#[tokio::test]
async fn links_open_until_revoked() {
    let fixture = fixture().await;
    let access = fixture.application.authorized(&fixture.owner);
    let share = access.share_message(fixture.message).await.unwrap();
    assert_eq!(share.token.len(), TOKEN_BYTES * 2);
    assert_eq!(access.share_message(fixture.message).await.unwrap(), share);
    assert!(fixture.opens(&share.token).await);
    assert_eq!(
        fixture
            .application
            .shared_raw_message(&share.token)
            .await
            .unwrap(),
        b"Subject: order\r\n\r\nbody"
    );
    assert!(matches!(
        fixture.application.shared_attachment(&share.token, 0).await,
        Err(ApplicationError::NotFound)
    ));
    for unknown in ["", "short", &"0".repeat(TOKEN_BYTES * 2), &"x".repeat(4096)] {
        assert!(!fixture.opens(unknown).await);
    }

    access.revoke_message_share(share.identifier).await.unwrap();
    assert!(!fixture.opens(&share.token).await);
    assert!(matches!(
        access.revoke_message_share(share.identifier).await,
        Err(ApplicationError::NotFound)
    ));
    let renewed = access.share_message(fixture.message).await.unwrap();
    assert_ne!(renewed.token, share.token);
}

/**
 * Mail deleted by everyone stays behind its link, and is deleted when the link is revoked.
 */
#[tokio::test]
async fn deleted_mail_lives_as_long_as_its_link() {
    let fixture = fixture().await;
    let access = fixture.application.authorized(&fixture.owner);
    let share = access.share_message(fixture.message).await.unwrap();
    access.delete_message(fixture.message).await.unwrap();
    assert!(fixture.opens(&share.token).await);
    assert!(!access.is_message_visible(fixture.message).await.unwrap());
    assert!(access.list_message_shares().await.unwrap()[0].deleted_from_mailbox);
    assert!(
        matches!(
            access.share_message(fixture.message).await,
            Err(ApplicationError::NotFound)
        ),
        "deleted mail cannot be shared again"
    );

    access.revoke_message_share(share.identifier).await.unwrap();
    assert!(
        fixture
            .storage
            .get_message(fixture.message)
            .await
            .unwrap()
            .is_none()
    );
}

/**
 * Losing the scope drops the link for good, while changes that keep access leave it alone.
 */
#[tokio::test]
async fn links_drop_when_their_owner_loses_access() {
    let fixture = fixture().await;
    let owner = fixture.application.authorized(&fixture.owner);
    let member = fixture
        .user("member", GlobalRole::Member, MailAccess::Scoped)
        .await;
    let access = fixture.application.authorized(&member);
    assert!(matches!(
        access.share_message(fixture.message).await,
        Err(ApplicationError::NotFound)
    ));
    let mut first = fixture.assign(&member, "order").await;
    let second = fixture.assign(&member, "order").await;
    let share = access.share_message(fixture.message).await.unwrap();
    let kept = owner.share_message(fixture.message).await.unwrap();
    // Deleted mail keeps its link too, as long as its owner could still read it.
    access.delete_message(fixture.message).await.unwrap();

    owner
        .remove_scope_assignment(member.id, second.identifier)
        .await
        .unwrap();
    assert!(fixture.opens(&share.token).await);
    first.filter = "subject contains \"invoice\"".into();
    owner.save_scope(first.clone()).await.unwrap();
    assert!(!fixture.opens(&share.token).await);
    first.filter = "subject contains \"order\"".into();
    owner.save_scope(first).await.unwrap();
    assert!(
        !fixture.opens(&share.token).await,
        "a dropped link must not come back with the access"
    );
    assert!(fixture.opens(&kept.token).await);
}

/**
 * Every way to take access away drops the link without waiting for a visitor.
 */
#[tokio::test]
async fn every_access_change_checks_the_links() {
    let fixture = fixture().await;
    let owner = fixture.application.authorized(&fixture.owner);
    for change in ["unassign", "delete scope", "mail access", "personal filter"] {
        let member = fixture
            .user(
                &change.replace(' ', "-"),
                GlobalRole::Member,
                MailAccess::Scoped,
            )
            .await;
        let scope = fixture.assign(&member, "order").await;
        let access = fixture.application.authorized(&member);
        if change == "mail access" {
            owner
                .update_user(
                    member.id,
                    UpdateAccount {
                        mail_access: Some(MailAccess::All),
                        ..no_changes()
                    },
                )
                .await
                .unwrap();
            owner
                .remove_scope_assignment(member.id, scope.identifier)
                .await
                .unwrap();
        }
        access.share_message(fixture.message).await.unwrap();
        match change {
            "unassign" => owner
                .remove_scope_assignment(member.id, scope.identifier)
                .await
                .unwrap(),
            "delete scope" => owner.delete_scope(scope.identifier).await.unwrap(),
            "mail access" => {
                owner
                    .update_user(
                        member.id,
                        UpdateAccount {
                            mail_access: Some(MailAccess::Scoped),
                            ..no_changes()
                        },
                    )
                    .await
                    .unwrap();
            }
            _ => {
                owner
                    .update_user(
                        member.id,
                        UpdateAccount {
                            personal_filter: Some("subject contains \"invoice\"".into()),
                            ..no_changes()
                        },
                    )
                    .await
                    .unwrap();
            }
        }
        assert!(
            fixture
                .storage
                .list_message_shares(Some(member.id))
                .await
                .unwrap()
                .is_empty(),
            "{change}"
        );
    }
}

/**
 * Opening a link checks access by itself, for changes made outside the management operations.
 */
#[tokio::test]
async fn opening_a_link_rechecks_access() {
    let fixture = fixture().await;
    let member = fixture
        .user("member", GlobalRole::Member, MailAccess::Scoped)
        .await;
    let scope = fixture.assign(&member, "order").await;
    let share = fixture
        .application
        .authorized(&member)
        .share_message(fixture.message)
        .await
        .unwrap();
    fixture
        .storage
        .remove_user_from_scope(member.id, scope.identifier)
        .await
        .unwrap();
    assert!(!fixture.opens(&share.token).await);
    assert!(
        fixture
            .storage
            .get_message_share(share.identifier)
            .await
            .unwrap()
            .is_none()
    );
}

/**
 * Viewers cannot share, Members manage their own links, and Owners manage everyone's.
 */
#[tokio::test]
async fn roles_limit_sharing_and_management() {
    let fixture = fixture().await;
    let owner = fixture.application.authorized(&fixture.owner);
    let viewer = fixture
        .user("viewer", GlobalRole::Viewer, MailAccess::All)
        .await;
    let member = fixture
        .user("member", GlobalRole::Member, MailAccess::All)
        .await;
    let member_access = fixture.application.authorized(&member);
    assert!(matches!(
        fixture
            .application
            .authorized(&viewer)
            .share_message(fixture.message)
            .await,
        Err(ApplicationError::Forbidden)
    ));
    let own = owner.share_message(fixture.message).await.unwrap();
    let theirs = member_access.share_message(fixture.message).await.unwrap();
    assert_ne!(own.token, theirs.token);
    assert_eq!(member_access.list_message_shares().await.unwrap().len(), 1);
    assert_eq!(owner.list_message_shares().await.unwrap().len(), 2);
    assert!(matches!(
        member_access.revoke_message_share(own.identifier).await,
        Err(ApplicationError::NotFound)
    ));
    owner.revoke_message_share(theirs.identifier).await.unwrap();
    assert!(!fixture.opens(&theirs.token).await);

    let theirs = member_access.share_message(fixture.message).await.unwrap();
    owner.delete_user(member.id).await.unwrap();
    assert!(!fixture.opens(&theirs.token).await);
    assert!(fixture.opens(&own.token).await);
}

/**
 * A runtime that does not share, such as the desktop app, neither creates nor opens links.
 */
#[tokio::test]
async fn disabled_sharing_closes_links() {
    let fixture = fixture().await;
    let access = fixture.application.authorized(&fixture.owner);
    let share = access.share_message(fixture.message).await.unwrap();
    fixture
        .application
        .set_message_sharing(MessageSharingDetails::default());
    assert!(!access.message_sharing().await.unwrap().enabled);
    assert!(!fixture.opens(&share.token).await);
    assert!(matches!(
        access.share_message(fixture.message).await,
        Err(ApplicationError::NotFound)
    ));
}
