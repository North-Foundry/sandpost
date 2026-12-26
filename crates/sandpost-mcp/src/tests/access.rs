//! Who may reach the endpoint: credentials, origins and revocation.
use super::*;
use sandpost_web_api::PublicOrigin;

/// A request that any valid token may make.
fn listing(secret: &str) -> Request<Body> {
    message(
        secret,
        &json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" }),
    )
}

/**
 * Missing, unknown, session and revoked credentials get the same refusal, on every method.
 */
#[tokio::test]
async fn only_valid_access_tokens_are_accepted() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let (status, _, body) = fixture.send(listing(&token.secret)).await;
    assert_eq!(status, StatusCode::OK, "{body}");

    let session = fixture
        .application
        .instance()
        .login(LoginRequest {
            email: "owner@example.test".into(),
            password: PASSWORD.into(),
            remember_me: false,
        })
        .await
        .unwrap()
        .token;
    fixture
        .application
        .authorized(&fixture.owner)
        .delete_access_token(token.identifier)
        .await
        .unwrap();
    let mut requests: Vec<_> = ["", "SANDPOST-unknown", &session, &token.secret]
        .into_iter()
        .map(listing)
        .collect();
    requests.push(Request::post("/mcp").body(Body::empty()).unwrap());
    requests.push(Request::get("/mcp").body(Body::empty()).unwrap());
    let mut cookie = listing("");
    cookie.headers_mut().remove(header::AUTHORIZATION);
    cookie.headers_mut().insert(
        header::COOKIE,
        format!("sandpost_session={session}").parse().unwrap(),
    );
    requests.push(cookie);
    for request in requests {
        let (status, headers, body) = fixture.send(request).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(body, json!({ "error": "access_token_required" }));
        assert_eq!(
            headers[header::WWW_AUTHENTICATE],
            "Bearer realm=\"sandpost\""
        );
    }
}

/**
 * Browser pages of other origins are refused even with a token; other programs send no origin.
 */
#[tokio::test]
async fn foreign_origins_are_refused() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let public = fixture.router.clone().layer(axum::Extension(
        PublicOrigin::parse("https://mail.example.test").unwrap(),
    ));
    for (router, origin, host, expected) in [
        (
            &fixture.router,
            "http://localhost:8025",
            "localhost:8025",
            StatusCode::OK,
        ),
        (
            &fixture.router,
            "http://evil.test",
            "localhost:8025",
            StatusCode::FORBIDDEN,
        ),
        (
            &fixture.router,
            "null",
            "localhost:8025",
            StatusCode::FORBIDDEN,
        ),
        (
            &public,
            "https://mail.example.test",
            "mail.example.test",
            StatusCode::OK,
        ),
        (
            &public,
            "http://mail.example.test",
            "mail.example.test",
            StatusCode::FORBIDDEN,
        ),
        (
            &public,
            "https://evil.test",
            "mail.example.test",
            StatusCode::FORBIDDEN,
        ),
    ] {
        let mut request = listing(&token.secret);
        request
            .headers_mut()
            .insert(header::ORIGIN, origin.parse().unwrap());
        request
            .headers_mut()
            .insert(header::HOST, host.parse().unwrap());
        let (status, _, _) = send(router, request).await;
        assert_eq!(status, expected, "{origin} to {host}");
    }
}

/**
 * A token sees exactly the mail its owner may read, and nothing by identifier either.
 */
#[tokio::test]
async fn tokens_are_bounded_by_their_owners_mail_access() {
    let fixture = Fixture::new().await;
    let identifier = fixture.capture("Subject: Private\n\nbody").await;
    let user = fixture
        .account(GlobalRole::Member, MailAccess::Scoped)
        .await;
    let token = fixture.token(&user, AccessTokenPermission::Organize).await;
    let found = fixture.read(&token, "search_messages", json!({})).await;
    assert_eq!(found["messages"], json!([]));
    assert_eq!(found["cursor"], 0);
    for (tool, arguments) in [
        ("get_message", json!({ "message_id": identifier })),
        ("get_message_source", json!({ "message_id": identifier })),
        (
            "get_attachment",
            json!({ "message_id": identifier, "index": 0 }),
        ),
        ("check_message_html", json!({ "message_id": identifier })),
        ("check_message_links", json!({ "message_id": identifier })),
    ] {
        let error = fixture.call(&token, tool, arguments).await.unwrap_err();
        assert!(error.starts_with("item not found"), "{tool}: {error}");
    }
    let trashed = fixture
        .read(
            &token,
            "trash_messages",
            json!({ "message_ids": [identifier] }),
        )
        .await;
    assert_eq!(trashed["changed"], 0);
}
