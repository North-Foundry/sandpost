//! Message share HTTP contracts: public reading, response headers and protected management.
use super::*;
use axum::http::HeaderMap;
use sandpost_application::MessageSharingDetails;
use serde_json::{Value, json};

/**
 * Send a request with an optional session and return its status, headers and body.
 */
async fn request(
    application: &Router,
    method: &str,
    path: &str,
    session: Option<&str>,
) -> (StatusCode, HeaderMap, Vec<u8>) {
    let mut request = Request::builder().method(method).uri(path);
    if let Some(session) = session {
        request = request.header(header::AUTHORIZATION, format!("Bearer {session}"));
    }
    let response = application
        .clone()
        .oneshot(request.body(Body::empty()).unwrap())
        .await
        .unwrap();
    let status = response.status();
    let headers = response.headers().clone();
    let body = response.into_body().collect().await.unwrap().to_bytes();
    (status, headers, body.to_vec())
}

/**
 * Assert the headers that keep a link out of caches, search engines and referrers.
 */
fn assert_protected(headers: &HeaderMap) {
    assert_eq!(headers[header::CACHE_CONTROL], "no-store");
    assert_eq!(headers[header::REFERRER_POLICY], "no-referrer");
    assert_eq!(headers["x-robots-tag"], "noindex, nofollow, noarchive");
}

/**
 * Store a message with one attachment and return its identifier.
 */
async fn store_message(storage: &Arc<dyn Storage>) -> MessageIdentifier {
    let raw_message = b"Subject: shared\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=part\r\n\r\n--part\r\nContent-Type: text/plain\r\n\r\nbody\r\n--part\r\nContent-Type: text/html\r\nContent-Disposition: attachment; filename=page.html\r\n\r\n<b>file</b>\r\n--part--\r\n".to_vec();
    let message = Message {
        identifier: MessageIdentifier::new(),
        facts: MessageFacts {
            subject: "shared".into(),
            ..MessageFacts::default()
        },
        raw_message,
        attachments: Vec::new(),
    };
    storage.insert_message(&message).await.unwrap();
    message.identifier
}

/**
 * Anyone reads a shared message until it is revoked, and every answer is protected.
 */
#[tokio::test]
async fn links_are_public_until_revoked() {
    let storage = memory_storage().await;
    let message = store_message(&storage).await;
    let (events, _) = tokio::sync::broadcast::channel(16);
    let (state, session) = initialized_state(storage, events).await;
    state.set_message_sharing(MessageSharingDetails {
        enabled: true,
        public_url: Some("https://mail.example.test".into()),
    });
    let application = router(state);
    let session = Some(session.as_str());
    let (status, _, body) = request(
        &application,
        "GET",
        "/api/v1/message-shares/server",
        session,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        serde_json::from_slice::<Value>(&body).unwrap(),
        json!({ "enabled": true, "public_url": "https://mail.example.test" })
    );
    let share_path = format!("/api/v1/messages/{message}/share");
    let (status, _, body) = request(&application, "POST", &share_path, session).await;
    assert_eq!(status, StatusCode::OK);
    let share: Value = serde_json::from_slice(&body).unwrap();
    let (_, _, repeated) = request(&application, "POST", &share_path, session).await;
    assert_eq!(repeated, body);
    let public = format!("/api/v1/shared/{}", share["token"].as_str().unwrap());

    let (status, headers, body) = request(&application, "GET", &public, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_protected(&headers);
    assert_eq!(
        serde_json::from_slice::<Value>(&body).unwrap()["facts"]["subject"],
        "shared"
    );
    let (status, headers, body) =
        request(&application, "GET", &format!("{public}/raw"), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_protected(&headers);
    assert!(body.starts_with(b"Subject: shared"));
    let (status, headers, body) = request(
        &application,
        "GET",
        &format!("{public}/attachments/0"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers[header::CONTENT_TYPE], "application/octet-stream");
    assert_eq!(headers[header::CONTENT_DISPOSITION], "attachment");
    assert_eq!(body, b"<b>file</b>");
    let (status, _, _) = request(
        &application,
        "GET",
        &format!("{public}/attachments/9"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (_, _, body) = request(&application, "GET", "/api/v1/message-shares", session).await;
    let listed: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(listed[0]["id"], share["id"]);
    assert_eq!(listed[0]["owner_name"], "Test Owner");
    assert_eq!(listed[0]["deleted_from_mailbox"], false);
    let revoke = format!("/api/v1/message-shares/{}", share["id"].as_str().unwrap());
    let (status, _, _) = request(&application, "DELETE", &revoke, session).await;
    assert_eq!(status, StatusCode::NO_CONTENT);

    let (_, _, unknown) = request(
        &application,
        "GET",
        &format!("/api/v1/shared/{}", "0".repeat(40)),
        None,
    )
    .await;
    for path in [public.clone(), format!("{public}/raw")] {
        let (status, headers, body) = request(&application, "GET", &path, None).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert_protected(&headers);
        assert_eq!(
            body, unknown,
            "a revoked link must look like an unknown one"
        );
    }
}

/**
 * Creating, listing and revoking links need a session.
 */
#[tokio::test]
async fn management_requires_a_session() {
    let (events, _) = tokio::sync::broadcast::channel(16);
    let (state, _) = initialized_state(memory_storage().await, events).await;
    let application = router(state);
    let identifier = "00000000-0000-4000-8000-000000000000";
    for (method, path) in [
        ("GET", "/api/v1/message-shares".to_owned()),
        ("GET", "/api/v1/message-shares/server".to_owned()),
        ("DELETE", format!("/api/v1/message-shares/{identifier}")),
        ("POST", format!("/api/v1/messages/{identifier}/share")),
    ] {
        let (status, _, _) = request(&application, method, &path, None).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{method} {path}");
    }
}

/**
 * The public page is served by the frontend without a session, with the protective headers.
 */
#[tokio::test]
async fn the_public_page_is_protected() {
    let directory = std::env::temp_dir().join(format!(
        "sandpost-web-api-shared-{}",
        MessageIdentifier::new()
    ));
    std::fs::create_dir_all(&directory).unwrap();
    std::fs::write(directory.join("index.html"), "page").unwrap();
    let (events, _) = tokio::sync::broadcast::channel(16);
    let (state, _) = initialized_state(memory_storage().await, events).await;
    let application = router_with_frontend(state, directory.clone());
    let (status, headers, body) = request(&application, "GET", "/s/token", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_protected(&headers);
    assert_eq!(body, b"page");
    let (_, headers, _) = request(&application, "GET", "/login", None).await;
    assert!(!headers.contains_key("x-robots-tag"));
    std::fs::remove_dir_all(directory).unwrap();
}
