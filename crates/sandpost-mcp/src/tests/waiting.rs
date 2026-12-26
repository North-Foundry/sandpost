//! Waiting for mail: nothing is missed, and waits end with their token, client or time.
use super::*;
use crate::waits::MAXIMUM_CONCURRENT_WAITS;
use std::time::{Duration, Instant};

/// Start a wait in the background.
fn wait(
    fixture: &Fixture,
    token: &Token,
    arguments: Value,
) -> tokio::task::JoinHandle<Result<Value, String>> {
    let router = fixture.router.clone();
    let secret = token.secret.clone();
    tokio::spawn(async move {
        call(&router, &secret, "wait_for_message", arguments)
            .await
            .map(|content| decoded(&content))
    })
}

/**
 * Read the position to wait from.
 */
async fn cursor(fixture: &Fixture, token: &Token) -> Value {
    fixture.read(token, "search_messages", json!({})).await["cursor"].clone()
}

/**
 * Mail that arrived between taking the cursor and waiting is returned at once, and older mail
 * never is.
 */
#[tokio::test]
async fn mail_that_already_arrived_is_returned_at_once() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    fixture.capture("Subject: Welcome old\n\nbody").await;
    let after = cursor(&fixture, &token).await;
    let expected = fixture.capture("Subject: Welcome new\n\nbody").await;
    let started = Instant::now();
    let result = fixture
        .read(
            &token,
            "wait_for_message",
            json!({ "after": after, "query": "subject contains \"Welcome\"" }),
        )
        .await;
    assert!(started.elapsed() < Duration::from_secs(3));
    assert_eq!(result["arrived"], true);
    assert_eq!(result["messages"].as_array().unwrap().len(), 1);
    assert_eq!(result["messages"][0]["id"], json!(expected));
    assert!(result["cursor"].as_u64() > after.as_u64());
}

/**
 * A wait skips mail that does not match and ends when a matching message arrives, even after more
 * announcements than the event buffer holds.
 */
#[tokio::test]
async fn a_wait_ends_with_the_matching_message() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let waiting = wait(
        &fixture,
        &token,
        json!({ "after": 0, "query": "subject == \"Reset\"", "timeout_seconds": 30 }),
    );
    tokio::time::sleep(Duration::from_millis(200)).await;
    for number in 0..20 {
        fixture
            .capture(&format!("Subject: Other {number}\n\nbody"))
            .await;
    }
    assert!(!waiting.is_finished());
    let started = Instant::now();
    let expected = fixture.capture("Subject: Reset\n\nbody").await;
    let result = waiting.await.unwrap().unwrap();
    assert!(started.elapsed() < Duration::from_secs(3));
    assert_eq!(result["messages"][0]["id"], json!(expected));
}

/**
 * A message whose announcement was lost is still found by the periodic check.
 */
#[tokio::test]
async fn an_unannounced_message_is_still_found() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let waiting = wait(
        &fixture,
        &token,
        json!({ "after": 0, "timeout_seconds": 20 }),
    );
    tokio::time::sleep(Duration::from_millis(200)).await;
    let event = fixture.store("Subject: Silent\n\nbody").await;
    let result = waiting.await.unwrap().unwrap();
    assert_eq!(result["messages"][0]["id"], json!(event.identifier));
}

/**
 * Without a match the wait ends in time and keeps the cursor, so that waiting again misses nothing.
 */
#[tokio::test]
async fn a_wait_without_mail_times_out_and_keeps_its_cursor() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    fixture.capture("Subject: Other\n\nbody").await;
    let started = Instant::now();
    let result = fixture
        .read(
            &token,
            "wait_for_message",
            json!({ "after": 0, "query": "subject == \"Never\"", "timeout_seconds": 1 }),
        )
        .await;
    assert!(started.elapsed() >= Duration::from_secs(1));
    assert!(started.elapsed() < Duration::from_secs(4));
    assert_eq!(result["arrived"], false);
    assert_eq!(result["cursor"], 0);
    for arguments in [
        json!({ "after": 0, "timeout_seconds": 0 }),
        json!({ "after": 0, "timeout_seconds": 51 }),
        json!({ "after": 0, "query": "subject ==" }),
        json!({}),
    ] {
        assert!(
            fixture
                .call(&token, "wait_for_message", arguments.clone())
                .await
                .is_err(),
            "{arguments}"
        );
    }
}

/**
 * Revoking the token during a wait ends it without revealing the message.
 */
#[tokio::test]
async fn a_revoked_token_stops_waiting() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let waiting = wait(&fixture, &token, json!({ "after": 0 }));
    tokio::time::sleep(Duration::from_millis(200)).await;
    fixture
        .application
        .authorized(&fixture.owner)
        .delete_access_token(token.identifier)
        .await
        .unwrap();
    fixture.capture("Subject: Secret\n\nbody").await;
    assert_eq!(
        waiting.await.unwrap().unwrap_err(),
        "the access token is no longer valid"
    );
}

/**
 * One token has a bounded number of waits, and a disconnected client gives its place back.
 */
#[tokio::test]
async fn waits_are_bounded_and_released_on_disconnection() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let other = fixture.owner_token().await;
    let waits: Vec<_> = (0..MAXIMUM_CONCURRENT_WAITS)
        .map(|_| wait(&fixture, &token, json!({ "after": 0 })))
        .collect();
    tokio::time::sleep(Duration::from_millis(300)).await;
    let short = json!({ "after": 0, "timeout_seconds": 1 });
    let error = fixture
        .call(&token, "wait_for_message", short.clone())
        .await
        .unwrap_err();
    assert!(error.contains("already has 4 calls waiting"), "{error}");
    fixture
        .call(&other, "wait_for_message", short.clone())
        .await
        .unwrap();
    for waiting in &waits {
        waiting.abort();
    }
    tokio::time::sleep(Duration::from_millis(300)).await;
    fixture
        .call(&token, "wait_for_message", short)
        .await
        .unwrap();
}
