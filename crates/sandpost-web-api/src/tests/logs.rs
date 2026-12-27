//! HTTP access to log files.
use super::smtp::{exchange, member_router};
use super::*;

/**
 * Owners read and download an hour's log and dismiss a crash; paths and other users are refused.
 */
#[tokio::test]
async fn only_owners_read_logs_and_never_by_path() {
    let (events, _) = tokio::sync::broadcast::channel(16);
    let (state, token) = initialized_state(memory_storage().await, events).await;
    let folder = std::env::temp_dir().join(MessageIdentifier::new().to_string());
    let day = folder.join("2026/12/27");
    std::fs::create_dir_all(&day).unwrap();
    std::fs::write(
        day.join("14-runtime.log"),
        "2026-12-27T14:00:01.000+01:00 INFO [sandpost] ready\n2026-12-27T14:00:02.000+01:00 ERROR [sandpost] broken for ann@example.test\n    stack:\n",
    )
    .unwrap();
    std::fs::write(
        folder.join("crash-runtime.json"),
        r#"{"source":"runtime","kind":"panic","hour":{"date":"2026-12-27","hour":14},"noticedAt":"2026-12-27T14:00:02+01:00","message":"broken","version":"1"}"#,
    )
    .unwrap();
    let state = state.with_log_directory(Some(folder.clone()));
    let owner = with_test_auth(router(state.clone()), token.clone());

    let (status, _, overview) = exchange(&owner, "GET", "/api/v1/logs", None).await;
    assert_eq!(status, StatusCode::OK, "{overview}");
    assert_eq!(overview["files"][0]["source"], "runtime");
    assert_eq!(overview["files"][0]["date"], "2026-12-27");
    assert_eq!(overview["crashes"][0]["kind"], "panic");

    let entries = "/api/v1/logs/entries?date=2026-12-27&hour=14";
    let (status, _, page) = exchange(&owner, "GET", &format!("{entries}&levels=error"), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(page["entries"][0]["message"], "broken for ann@example.test");
    assert_eq!(page["entries"].as_array().unwrap().len(), 1);
    for invalid in ["&levels=loud", "&limit=0", "&source=../runtime"] {
        let (status, _, _) = exchange(&owner, "GET", &format!("{entries}{invalid}"), None).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{invalid}");
    }

    let file = "/api/v1/logs/files/2026-12-27/14/runtime";
    let (status, headers, text) = exchange(&owner, "GET", file, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers[header::CONTENT_DISPOSITION], "attachment");
    assert!(text.as_str().unwrap().ends_with("stack:\n"));
    for (uri, expected) in [
        ("2026-12-27/15/runtime", StatusCode::NOT_FOUND),
        ("2026-12-27/24/runtime", StatusCode::BAD_REQUEST),
        ("..%2F..%2Fetc/14/runtime", StatusCode::BAD_REQUEST),
        ("2026-12-27/14/..%2Fsecret", StatusCode::BAD_REQUEST),
    ] {
        let (status, _, _) =
            exchange(&owner, "GET", &format!("/api/v1/logs/files/{uri}"), None).await;
        assert_eq!(status, expected, "{uri}");
    }

    let report = "/api/v1/logs/report?date=2026-12-27&hour=14";
    let (status, _, preview) = exchange(&owner, "GET", report, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(preview["files"][0]["name"], "report.txt");
    let log = preview["files"][1]["text"].as_str().unwrap();
    assert!(log.contains("broken for <email-1>") && !log.contains("ann@"));
    let archive = "/api/v1/logs/report/archive?date=2026-12-27&hour=14";
    let (status, headers, _) = exchange(&owner, "GET", archive, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers[header::CONTENT_TYPE], "application/zip");

    let member = member_router(&state, &token, "logs@example.test", GlobalRole::Member).await;
    let crash = "/api/v1/logs/crashes/runtime";
    for (method, uri) in [
        ("GET", "/api/v1/logs"),
        ("GET", entries),
        ("GET", file),
        ("GET", report),
        ("GET", archive),
        ("DELETE", crash),
    ] {
        let (status, _, _) = exchange(&member, method, uri, None).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{method} {uri}");
    }
    let error = serde_json::json!({ "message": "broken", "stack": "at main" });
    let errors = "/api/v1/logs/interface-errors";
    let (status, _, _) = exchange(&member, "POST", errors, Some(error.clone())).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (status, _, _) = exchange(&router(state), "POST", errors, Some(error)).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    let (status, _, _) = exchange(&owner, "DELETE", crash, None).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (_, _, overview) = exchange(&owner, "GET", "/api/v1/logs", None).await;
    assert!(overview["crashes"].as_array().unwrap().is_empty());
    std::fs::remove_dir_all(folder).unwrap();
}
