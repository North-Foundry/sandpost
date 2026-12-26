//! Access token HTTP contracts: one-time secrets, ownership, and separation from sessions.
use super::*;
use serde_json::{Value, json};

/**
 * Send a request with a bearer credential and return its status, cache policy and JSON body.
 */
async fn request(
    application: &Router,
    method: &str,
    path: &str,
    credential: Option<&str>,
    body: Option<Value>,
) -> (StatusCode, Option<String>, Value) {
    let mut request = Request::builder()
        .method(method)
        .uri(path)
        .header(header::CONTENT_TYPE, "application/json");
    if let Some(credential) = credential {
        request = request.header(header::AUTHORIZATION, format!("Bearer {credential}"));
    }
    let response = application
        .clone()
        .oneshot(
            request
                .body(body.map_or_else(Body::empty, |body| Body::from(body.to_string())))
                .unwrap(),
        )
        .await
        .unwrap();
    let status = response.status();
    let cache = response
        .headers()
        .get(header::CACHE_CONTROL)
        .map(|value| value.to_str().unwrap().to_owned());
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    (
        status,
        cache,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

/**
 * The secret appears only in the creation response, and the token can be listed and deleted.
 */
#[tokio::test]
async fn tokens_are_issued_once_listed_and_deleted() {
    let (events, _) = tokio::sync::broadcast::channel(16);
    let (state, session) = initialized_state(memory_storage().await, events).await;
    let application = router(state);
    let path = "/api/v1/access-tokens";
    let (status, _, server) = request(
        &application,
        "GET",
        "/api/v1/mcp/server",
        Some(&session),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        server,
        json!({ "enabled": false, "url": null, "public": false })
    );
    let (status, cache, issued) = request(
        &application,
        "POST",
        path,
        Some(&session),
        Some(json!({ "name": "Agent", "permission": "organize", "expires_in_days": 30 })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(cache.as_deref(), Some("no-store"));
    let secret = issued["secret"].as_str().unwrap();
    assert_eq!(issued["access_token"]["permission"], "organize");
    let (status, _, listed) = request(&application, "GET", path, Some(&session), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(listed.as_array().unwrap().len(), 1);
    assert!(!listed.to_string().contains(secret));

    for path in ["/api/v1/session", "/api/v1/messages", path] {
        let (status, _, _) = request(&application, "GET", path, Some(secret), None).await;
        assert_eq!(
            status,
            StatusCode::UNAUTHORIZED,
            "an access token must not authenticate {path}"
        );
    }

    let token_path = format!("{path}/{}", issued["access_token"]["id"].as_str().unwrap());
    let (status, _, _) = request(&application, "DELETE", &token_path, Some(&session), None).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (status, _, _) = request(&application, "DELETE", &token_path, Some(&session), None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

/**
 * Every route needs a session, and invalid definitions are refused.
 */
#[tokio::test]
async fn token_routes_require_a_session_and_valid_input() {
    let (events, _) = tokio::sync::broadcast::channel(16);
    let (state, session) = initialized_state(memory_storage().await, events).await;
    let application = router(state);
    for (method, path) in [
        ("GET", "/api/v1/mcp/server"),
        ("GET", "/api/v1/access-tokens"),
        ("POST", "/api/v1/access-tokens"),
        (
            "DELETE",
            "/api/v1/access-tokens/00000000-0000-4000-8000-000000000000",
        ),
    ] {
        let (status, _, _) = request(&application, method, path, None, None).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{method} {path}");
    }
    for (body, expected) in [
        (json!({ "name": "  " }), StatusCode::BAD_REQUEST),
        (
            json!({ "name": "Agent", "expires_in_days": 0 }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "name": "Agent", "permission": "administer" }),
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
    ] {
        let (status, _, _) = request(
            &application,
            "POST",
            "/api/v1/access-tokens",
            Some(&session),
            Some(body.clone()),
        )
        .await;
        assert_eq!(status, expected, "{body}");
    }
}
