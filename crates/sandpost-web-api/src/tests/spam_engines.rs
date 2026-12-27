//! HTTP administration of spam engines.
use super::smtp::{exchange, member_router};
use super::*;
use sandpost_application::SpamCheckSettings;

/**
 * Owners see the catalog and cannot change an engine that is not installed; others see nothing.
 */
#[tokio::test]
async fn only_owners_manage_spam_engines() {
    let (events, _) = tokio::sync::broadcast::channel(16);
    let (state, token) = initialized_state(memory_storage().await, events).await;
    let folder = std::env::temp_dir().join(MessageIdentifier::new().to_string());
    let state = state.with_spam_check_settings(Some(SpamCheckSettings::new(
        folder.join("packages"),
        folder.join("state"),
    )));
    let owner = with_test_auth(router(state.clone()), token.clone());
    let (status, _, engines) = exchange(&owner, "GET", "/api/v1/spam/engines", None).await;
    assert_eq!(status, StatusCode::OK);
    let listed = engines
        .as_array()
        .unwrap()
        .iter()
        .find(|engine| engine["id"] == "spamassassin")
        .unwrap();
    assert_eq!(listed["enabled"], false);
    assert!(listed["version"].is_null());
    let version = listed["versions"][0]["version"].as_str().unwrap();
    assert!(listed["versions"][0]["installed"].is_null());
    let settings = serde_json::json!({ "enabled": true, "default_rules": true });
    let engine = "/api/v1/spam/engines/spamassassin";
    let (status, _, _) = exchange(&owner, "PUT", engine, Some(settings.clone())).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    for unknown in ["unknown/versions/1", "spamassassin/versions/1"] {
        let uri = format!("/api/v1/spam/engines/{unknown}");
        let (status, _, _) = exchange(&owner, "POST", &uri, None).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{unknown}");
    }

    let member = member_router(&state, &token, "spam@example.test", GlobalRole::Member).await;
    for (method, uri, body) in [
        ("GET", "/api/v1/spam/engines".to_owned(), None),
        ("PUT", engine.to_owned(), Some(settings)),
        ("DELETE", engine.to_owned(), None),
        ("POST", format!("{engine}/versions/{version}"), None),
        ("DELETE", format!("{engine}/versions/{version}"), None),
        (
            "POST",
            format!("{engine}/versions/{version}/rules/validate"),
            None,
        ),
    ] {
        let (status, _, _) = exchange(&member, method, &uri, body).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{method} {uri}");
    }
}
