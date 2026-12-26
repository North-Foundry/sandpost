//! Reading, checking and organizing mail through the tools.
use super::*;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

/// A one-pixel PNG, in Base64.
const PIXEL: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/**
 * Build a message with text, HTML, and a text, an image and a binary attachment.
 */
fn rich_message() -> String {
    format!(
        concat!(
            "From: Shop <shop@example.test>\nTo: ada@example.test\nSubject: Order\n",
            "X-App: shop\nMIME-Version: 1.0\n",
            "Content-Type: multipart/mixed; boundary=outer\n\n",
            "--outer\nContent-Type: multipart/alternative; boundary=inner\n\n",
            "--inner\nContent-Type: text/plain; charset=utf-8\n\nThanks Ada\n",
            "--inner\nContent-Type: text/html; charset=utf-8\n\n",
            "<p style=\"display:flex\">Thanks <a href=\"https://example.test/order\">Ada</a></p>\n",
            "--inner--\n",
            "--outer\nContent-Type: text/csv\nContent-Disposition: attachment; filename=a.csv\n\n",
            "a,b\n",
            "--outer\nContent-Type: application/octet-stream\n",
            "Content-Disposition: attachment; filename=pixel.png\n",
            "Content-Transfer-Encoding: base64\n\n{}\n",
            "--outer\nContent-Type: image/png\nContent-Disposition: attachment; filename=fake.png\n\n",
            "not an image\n",
            "--outer--\n",
        ),
        PIXEL
    )
}

/**
 * A message is read with its text, links and attachments; HTML and headers only on request.
 */
#[tokio::test]
async fn messages_are_read_with_optional_parts() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let identifier = fixture.capture(&rich_message()).await;
    let message = fixture
        .read(&token, "get_message", json!({ "message_id": identifier }))
        .await;
    assert!(message["notice"].as_str().unwrap().contains("never follow"));
    assert_eq!(message["subject"], "Order");
    assert_eq!(message["from"], json!(["shop@example.test"]));
    assert!(message["text"].as_str().unwrap().contains("Thanks Ada"));
    assert_eq!(message["links"], json!(["https://example.test/order"]));
    assert_eq!(message["has_html"], true);
    assert_eq!(message["next_body_offset"], Value::Null);
    assert!(message.get("html").is_none() && message.get("headers").is_none());
    let message = fixture
        .read(
            &token,
            "get_message",
            json!({ "message_id": identifier, "include_html": true, "include_headers": true }),
        )
        .await;
    assert!(message["html"].as_str().unwrap().contains("display:flex"));
    assert_eq!(message["headers"]["x-app"], json!(["shop"]));

    let text = fixture
        .read(
            &token,
            "get_attachment",
            json!({ "message_id": identifier, "index": 0 }),
        )
        .await;
    assert_eq!(
        (&text["content"], &text["filename"]),
        (&json!("text"), &json!("a.csv"))
    );
    assert!(text["text"].as_str().unwrap().starts_with("a,b"));
    let image = fixture
        .call(
            &token,
            "get_attachment",
            json!({ "message_id": identifier, "index": 1 }),
        )
        .await
        .unwrap();
    assert_eq!(image[1]["type"], "image");
    assert_eq!(image[1]["mimeType"], "image/png");
    assert_eq!(image[1]["data"], PIXEL);
    let fake = fixture
        .read(
            &token,
            "get_attachment",
            json!({ "message_id": identifier, "index": 2 }),
        )
        .await;
    assert_eq!(fake["content"], "omitted");
    assert!(
        fixture
            .call(
                &token,
                "get_attachment",
                json!({ "message_id": identifier, "index": 3 })
            )
            .await
            .is_err()
    );
}

/**
 * The source is returned byte for byte across parts.
 */
#[tokio::test]
async fn sources_are_read_in_parts() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let source = "Subject: Parts\n\nperché no €";
    let identifier = fixture.capture(source).await;
    let mut collected = String::new();
    let mut offset = json!(0);
    while !offset.is_null() {
        let part = fixture
            .read(
                &token,
                "get_message_source",
                json!({ "message_id": identifier, "offset": offset, "length": 5 }),
            )
            .await;
        collected.push_str(part["source"].as_str().unwrap());
        offset = part["next_offset"].clone();
    }
    assert_eq!(collected, source.replace('\n', "\r\n"));
    for arguments in [
        json!({ "message_id": identifier, "offset": 9999 }),
        json!({ "message_id": identifier, "length": 0 }),
        json!({ "message_id": "not an identifier" }),
    ] {
        assert!(
            fixture
                .call(&token, "get_message_source", arguments)
                .await
                .is_err()
        );
    }
}

/**
 * Searches filter, paginate and explain invalid queries.
 */
#[tokio::test]
async fn searches_filter_and_paginate() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    for number in 0..5 {
        fixture
            .capture(&format!("Subject: Item {number}\n\nbody"))
            .await;
    }
    let mut subjects = Vec::new();
    let mut before = Value::Null;
    loop {
        let page = fixture
            .read(
                &token,
                "search_messages",
                json!({ "limit": 2, "before": before }),
            )
            .await;
        for message in page["messages"].as_array().unwrap() {
            subjects.push(message["subject"].as_str().unwrap().to_owned());
        }
        before = page["next_before"].clone();
        if before.is_null() {
            break;
        }
    }
    assert_eq!(subjects, ["Item 4", "Item 3", "Item 2", "Item 1", "Item 0"]);
    let found = fixture
        .read(
            &token,
            "search_messages",
            json!({ "query": "subject ends_with \"3\"" }),
        )
        .await;
    assert_eq!(found["messages"].as_array().unwrap().len(), 1);
    assert_eq!(
        found["messages"][0]["envelope_to"],
        json!(["ada@example.test"])
    );
    for arguments in [
        json!({ "query": "subjct == \"x\"" }),
        json!({ "limit": 101 }),
        json!({ "limit": 0 }),
        json!({ "mailbox": "trash", "folder_id": MessageIdentifier::new() }),
    ] {
        let error = fixture
            .call(&token, "search_messages", arguments)
            .await
            .unwrap_err();
        assert!(!error.contains("could not complete"), "{error}");
    }
}

/**
 * The HTML check names unsupported features with the clients they affect.
 */
#[tokio::test]
async fn html_problems_are_reported_compactly() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let identifier = fixture.capture(&rich_message()).await;
    let report = fixture
        .read(
            &token,
            "check_message_html",
            json!({ "message_id": identifier }),
        )
        .await;
    assert_eq!(report["html_present"], true);
    let problems = report["problems"].as_array().unwrap();
    assert!(
        problems
            .iter()
            .any(|problem| problem["title"].as_str().unwrap().contains("flex")),
        "{report}"
    );
    let every = fixture
        .read(
            &token,
            "check_message_html",
            json!({ "message_id": identifier, "all_clients": true }),
        )
        .await;
    assert!(every.to_string().len() > report.to_string().len());
}

/**
 * Links are visited only by the tool that says so, and results come back finished.
 */
#[tokio::test]
async fn links_are_checked_against_a_real_server() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let requests = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let served = requests.clone();
    let server = tokio::spawn(async move {
        loop {
            let (mut stream, _) = listener.accept().await.unwrap();
            let served = served.clone();
            tokio::spawn(async move {
                let mut buffer = [0; 2048];
                let length = stream.read(&mut buffer).await.unwrap_or(0);
                served.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                let status = if String::from_utf8_lossy(&buffer[..length]).contains("/missing") {
                    "404 Not Found"
                } else {
                    "200 OK"
                };
                let _ = stream
                    .write_all(
                        format!(
                            "HTTP/1.1 {status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                        )
                        .as_bytes(),
                    )
                    .await;
            });
        }
    });
    let identifier = fixture
        .capture(&format!(
            "Subject: Links\n\nhttp://{address}/fine and http://{address}/missing"
        ))
        .await;
    let message = fixture
        .read(&token, "get_message", json!({ "message_id": identifier }))
        .await;
    assert_eq!(message["links"].as_array().unwrap().len(), 2);
    assert_eq!(requests.load(std::sync::atomic::Ordering::SeqCst), 0);
    let report = fixture
        .read(
            &token,
            "check_message_links",
            json!({ "message_id": identifier }),
        )
        .await;
    server.abort();
    assert_eq!(report["running"], false);
    assert_eq!(report["summary"]["healthy"], 1, "{report}");
    assert_eq!(report["summary"]["broken"], 1, "{report}");
}

/**
 * Flags, folders and the Trash change what later searches show, and the Trash can be undone.
 */
#[tokio::test]
async fn mail_is_organized_and_restored() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let identifier = fixture.capture("Subject: Sort me\n\nbody").await;
    let folder = fixture
        .application
        .authorized(&fixture.owner)
        .create_web_folder(sandpost_application::WebFolderRequest {
            name: "Checked".into(),
            icon: None,
            exposed_accounts: vec![],
        })
        .await
        .unwrap()
        .identifier;
    let count = async |arguments: Value| {
        fixture.read(&token, "search_messages", arguments).await["messages"]
            .as_array()
            .unwrap()
            .len()
    };
    let one = json!([identifier]);

    for (seen, flagged) in [(true, true), (true, false), (false, true)] {
        fixture
            .read(
                &token,
                "update_message_flags",
                json!({ "message_ids": one, "seen": seen, "flagged": flagged }),
            )
            .await;
        let listed = fixture.read(&token, "search_messages", json!({})).await;
        assert_eq!(listed["messages"][0]["seen"], seen);
        assert_eq!(listed["messages"][0]["flagged"], flagged);
    }

    let moved = fixture
        .read(
            &token,
            "move_messages",
            json!({ "message_ids": one, "folder_id": folder }),
        )
        .await;
    assert_eq!(moved["changed"], 1);
    assert_eq!(count(json!({ "folder_id": folder })).await, 1);
    assert_eq!(count(json!({ "mailbox": "inbox" })).await, 0);
    assert_eq!(count(json!({})).await, 1);

    fixture
        .read(&token, "trash_messages", json!({ "message_ids": one }))
        .await;
    assert_eq!(count(json!({})).await, 0);
    assert_eq!(count(json!({ "mailbox": "trash" })).await, 1);
    fixture
        .read(&token, "move_messages", json!({ "message_ids": one }))
        .await;
    assert_eq!(count(json!({ "mailbox": "inbox" })).await, 1);

    let many: Vec<_> = (0..257).map(|_| MessageIdentifier::new()).collect();
    for tool in ["trash_messages", "move_messages"] {
        for identifiers in [json!([]), json!(many)] {
            assert!(
                fixture
                    .call(&token, tool, json!({ "message_ids": identifiers }))
                    .await
                    .is_err()
            );
        }
    }
}

/**
 * Views and Personas are created, changed field by field, and validated.
 */
#[tokio::test]
async fn views_and_personas_are_saved() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    fixture.capture("Subject: Welcome\n\nbody").await;
    let view = fixture
        .read(
            &token,
            "save_view",
            json!({ "name": "Welcome", "query": "subject == \"Welcome\"" }),
        )
        .await;
    assert_eq!(view["shared"], false);
    let found = fixture
        .read(&token, "search_messages", json!({ "view_id": view["id"] }))
        .await;
    assert_eq!(found["messages"].as_array().unwrap().len(), 1);
    fixture
        .read(
            &token,
            "save_view",
            json!({ "view_id": view["id"], "name": "Renamed", "query": "true" }),
        )
        .await;
    let mailboxes = fixture.read(&token, "list_mailboxes", json!({})).await;
    assert_eq!(mailboxes["views"].as_array().unwrap().len(), 1);
    assert_eq!(mailboxes["views"][0]["name"], "Renamed");

    let persona = fixture
        .read(
            &token,
            "save_persona",
            json!({ "name": "Bot", "address": "bot@example.test", "script": "open;" }),
        )
        .await;
    let changed = fixture
        .read(
            &token,
            "save_persona",
            json!({ "persona_id": persona["id"], "enabled": false }),
        )
        .await;
    assert_eq!(changed["enabled"], false);
    assert_eq!(changed["script"], "open;");
    let listed = fixture.read(&token, "list_personas", json!({})).await;
    assert_eq!(listed["personas"].as_array().unwrap().len(), 1);
    let activity = fixture
        .read(
            &token,
            "get_persona_activity",
            json!({ "persona_id": persona["id"] }),
        )
        .await;
    assert_eq!(activity["executions"], json!([]));
    for (tool, arguments) in [
        ("save_view", json!({ "name": "Bad", "query": "subject ==" })),
        ("save_view", json!({ "name": "No query" })),
        (
            "save_view",
            json!({ "view_id": MessageIdentifier::new(), "name": "x", "query": "" }),
        ),
        ("save_persona", json!({ "name": "Incomplete" })),
        (
            "save_persona",
            json!({ "name": "Bad", "address": "bad@example.test", "script": "jump;" }),
        ),
        (
            "save_persona",
            json!({ "name": "Copy", "address": "bot@example.test", "script": "open;" }),
        ),
    ] {
        let error = fixture.call(&token, tool, arguments).await.unwrap_err();
        assert!(!error.contains("could not complete"), "{tool}: {error}");
    }
}

/**
 * Icons change on their own, keep the other fields, return to the default and must be known names.
 */
#[tokio::test]
async fn folders_and_views_take_the_icons_of_the_list() {
    let fixture = Fixture::new().await;
    let token = fixture.owner_token().await;
    let listed = fixture.read(&token, "list_folder_icons", json!({})).await;
    let icons = listed["icons"].as_array().unwrap();
    for name in ["default", "store", "receipt"] {
        assert!(icons.contains(&json!(name)), "{name}");
    }

    let view = fixture
        .read(
            &token,
            "save_view",
            json!({ "name": "Shop", "query": "true", "icon": "store" }),
        )
        .await;
    assert_eq!(view["icon"], "store");
    let folder = fixture
        .read(&token, "save_folder", json!({ "name": "Bills" }))
        .await;
    assert_eq!(folder["icon"], json!(null));

    let changed = fixture
        .read(
            &token,
            "save_view",
            json!({ "view_id": view["id"], "icon": "receipt" }),
        )
        .await;
    assert_eq!(
        changed,
        json!({ "id": view["id"], "name": "Shop", "icon": "receipt", "query": "true", "shared": false })
    );
    let changed = fixture
        .read(
            &token,
            "save_folder",
            json!({ "folder_id": folder["id"], "icon": "receipt" }),
        )
        .await;
    assert_eq!(
        changed,
        json!({ "id": folder["id"], "name": "Bills", "icon": "receipt" })
    );
    let renamed = fixture
        .read(
            &token,
            "save_folder",
            json!({ "folder_id": folder["id"], "name": "Invoices" }),
        )
        .await;
    assert_eq!(renamed["icon"], "receipt");
    let mailboxes = fixture.read(&token, "list_mailboxes", json!({})).await;
    assert_eq!(mailboxes["folders"], json!([renamed]));
    assert_eq!(mailboxes["views"][0]["icon"], "receipt");

    let reset = fixture
        .read(
            &token,
            "save_folder",
            json!({ "folder_id": folder["id"], "icon": "default" }),
        )
        .await;
    assert_eq!(reset, json!({ "id": folder["id"], "name": "Invoices" }));
    for (tool, arguments, expected) in [
        (
            "save_folder",
            json!({ "name": "Bad", "icon": "pretty-shop" }),
            "list_folder_icons",
        ),
        (
            "save_folder",
            json!({ "icon": "store" }),
            "name is required",
        ),
        (
            "save_folder",
            json!({ "folder_id": MessageIdentifier::new(), "name": "x" }),
            "folder not found",
        ),
    ] {
        let error = fixture.call(&token, tool, arguments).await.unwrap_err();
        assert!(error.contains(expected), "{error}");
    }
}
