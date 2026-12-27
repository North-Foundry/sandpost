//! Recognizing the copy of captured mail that a client uploads after sending.
use super::*;
use sandpost_mime::RawMessage;

/// The header of the captured reply, as a mail client uploads it again.
const REPLY: &str = "From: Me <me@example.test>\r\nTo: demo@example.test\r\nSubject: Re: Demo\r\nMessage-ID: <reply@example.test>\r\nContent-Type: multipart/mixed; boundary=\"b\"\r\n\r\n";

/**
 * Capture a raw message addressed to a recipient domain.
 */
async fn capture(fixture: &Fixture, raw: &str) -> MessageIdentifier {
    let message = RawMessage::new(raw).parse().unwrap();
    fixture.storage.insert_message(&message).await.unwrap();
    message.identifier
}

/**
 * Only the same Message-ID, sender and subject together identify a captured message.
 */
#[tokio::test]
async fn only_the_same_message_is_recognized() {
    let fixture = Fixture::new().await;
    let owner = fixture
        .user("Owner", GlobalRole::Owner, MailAccess::All)
        .await;
    capture(&fixture, &format!("{REPLY}--b\r\n\r\nBody\r\n--b--\r\n")).await;
    capture(
        &fixture,
        "From: me@example.test\r\nSubject: None\r\n\r\nBody",
    )
    .await;
    for mode in [ImapAccountMode::Mirror, ImapAccountMode::Independent] {
        let issued = fixture.account(&owner, mode).await;
        let session = fixture.login(&issued).await;
        assert!(session.has_captured(REPLY.as_bytes()).await.unwrap());
        for other in [
            REPLY.replace("reply@", "gmail@"),
            REPLY.replace("Re: Demo", "Invoice"),
            REPLY.replace("me@example.test", "bank@example.test"),
            "From: me@example.test\r\nSubject: None\r\n\r\n".into(),
            String::new(),
        ] {
            assert!(
                !session.has_captured(other.as_bytes()).await.unwrap(),
                "{other}"
            );
        }
    }
}

/**
 * Mail the owner may not read or has permanently deleted is not recognized.
 */
#[tokio::test]
async fn inaccessible_and_deleted_mail_is_not_recognized() {
    let fixture = Fixture::new().await;
    let member = fixture
        .user("Member", GlobalRole::Member, MailAccess::Scoped)
        .await;
    let message = capture(&fixture, REPLY).await;
    let issued = fixture.account(&member, ImapAccountMode::Mirror).await;
    let session = fixture.login(&issued).await;
    assert!(!session.has_captured(REPLY.as_bytes()).await.unwrap());
    fixture.scope(&member, "true").await;
    assert!(session.has_captured(REPLY.as_bytes()).await.unwrap());
    fixture
        .as_user(&member)
        .delete_message(message)
        .await
        .unwrap();
    assert!(!session.has_captured(REPLY.as_bytes()).await.unwrap());
}
