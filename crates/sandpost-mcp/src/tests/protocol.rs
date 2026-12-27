//! Protocol versions, the tool catalogue and transport limits.
use super::*;
use crate::{
    disabled_router,
    tools::{Access, REGISTRY},
};
use std::collections::BTreeSet;

/// Metadata every request of the 2026-07-28 protocol carries.
fn modern_metadata() -> Value {
    json!({
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientInfo": { "name": "test", "version": "1" },
        "io.modelcontextprotocol/clientCapabilities": {},
    })
}

/**
 * Older clients that initialize and clients of the current protocol are both served.
 */
#[tokio::test]
async fn older_and_current_protocols_are_served() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let (status, headers, body) = fixture
        .send(message(
            &token.secret,
            &json!({
                "jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": {
                    "protocolVersion": "2025-06-18",
                    "capabilities": {},
                    "clientInfo": { "name": "test", "version": "1" },
                },
            }),
        ))
        .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["result"]["serverInfo"]["name"], "sandpost");
    assert!(
        body["result"]["instructions"]
            .as_str()
            .unwrap()
            .contains("wait_for_message")
    );
    assert!(!headers.contains_key("mcp-session-id"));

    for (method, name, parameters) in [
        ("server/discover", None, json!({})),
        ("tools/list", None, json!({})),
        (
            "tools/call",
            Some("get_context"),
            json!({ "name": "get_context", "arguments": {} }),
        ),
    ] {
        let mut parameters = parameters;
        parameters["_meta"] = modern_metadata();
        let mut request = message(
            &token.secret,
            &json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": parameters }),
        );
        let headers = request.headers_mut();
        headers.insert("MCP-Protocol-Version", "2026-07-28".parse().unwrap());
        headers.insert("Mcp-Method", method.parse().unwrap());
        if let Some(name) = name {
            headers.insert("Mcp-Name", name.parse().unwrap());
        }
        let (status, _, body) = fixture.send(request).await;
        assert_eq!(status, StatusCode::OK, "{method}: {body}");
        assert!(body.get("result").is_some(), "{method}: {body}");
        if method == "tools/list" {
            assert_eq!(body["result"]["cacheScope"], "private");
        }
    }
}

/**
 * Tools are listed in a fixed order, described, and take only the arguments they declare.
 */
#[tokio::test]
async fn the_catalogue_is_complete_and_strict() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let (_, _, body) = fixture
        .send(message(
            &token.secret,
            &json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" }),
        ))
        .await;
    let tools = body["result"]["tools"].as_array().unwrap();
    let names: Vec<_> = tools.iter().map(|tool| tool["name"].clone()).collect();
    let expected: Vec<_> = REGISTRY.iter().map(|tool| json!(tool.name)).collect();
    assert_eq!(names, expected);
    assert_eq!(
        REGISTRY
            .iter()
            .map(|tool| tool.name)
            .collect::<BTreeSet<_>>()
            .len(),
        REGISTRY.len()
    );
    for (tool, registered) in tools.iter().zip(REGISTRY) {
        assert!(tool["description"].as_str().unwrap().len() > 40, "{tool}");
        assert_eq!(tool["inputSchema"]["type"], "object", "{tool}");
        assert_eq!(tool["inputSchema"]["additionalProperties"], false, "{tool}");
        assert_eq!(
            tool["annotations"]["readOnlyHint"],
            matches!(registered.access, Access::Read | Access::Owner),
            "a tool that changes something must need the organize permission: {tool}"
        );
        let error = fixture
            .call(&token, registered.name, json!({ "unexpected": 1 }))
            .await
            .unwrap_err();
        assert!(error.starts_with("invalid arguments"), "{error}");
    }
    let error = fixture
        .call(&token, "delete_everything", json!({}))
        .await
        .unwrap_err();
    assert_eq!(error, "unknown tool");
}

/**
 * Oversized requests, other methods, OAuth discovery and a disabled endpoint are refused.
 */
#[tokio::test]
async fn transport_limits_and_unavailable_paths() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let oversized = json!({ "jsonrpc": "2.0", "id": 1, "method": "x".repeat(300 * 1024) });
    let (status, _, _) = fixture.send(message(&token.secret, &oversized)).await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    let get = Request::get("/mcp")
        .header(header::HOST, "localhost:8025")
        .header(header::AUTHORIZATION, format!("Bearer {}", token.secret))
        .header(header::ACCEPT, "text/event-stream")
        .body(Body::empty())
        .unwrap();
    assert_eq!(fixture.send(get).await.0, StatusCode::METHOD_NOT_ALLOWED);
    let discovery = Request::get("/.well-known/oauth-protected-resource/mcp")
        .body(Body::empty())
        .unwrap();
    assert_eq!(fixture.send(discovery).await.0, StatusCode::NOT_FOUND);
    let (status, _, _) = send(
        &disabled_router(),
        message(
            &token.secret,
            &json!({ "jsonrpc": "2.0", "id": 1, "method": "ping" }),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}
