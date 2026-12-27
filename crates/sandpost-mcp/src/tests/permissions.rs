//! Every tool with every role and token permission.
use super::*;
use crate::tools::{Access, REGISTRY};

/**
 * Return valid arguments for a tool, given a readable message and an owned Persona.
 *
 * A new tool must be added here, which is what keeps the matrix complete.
 */
fn arguments(tool: &str, message: MessageIdentifier, persona: &Value) -> Value {
    match tool {
        "get_context" | "search_messages" | "list_mailboxes" | "list_folder_icons"
        | "list_personas" | "list_spam_engines" => {
            json!({})
        }
        "wait_for_message" => json!({ "after": 0, "timeout_seconds": 1 }),
        "get_message"
        | "get_message_source"
        | "check_message_html"
        | "check_message_spam"
        | "check_message_links" => {
            json!({ "message_id": message })
        }
        "get_attachment" => json!({ "message_id": message, "index": 0 }),
        "get_persona_activity" => json!({ "persona_id": persona }),
        "update_message_flags" => json!({ "message_ids": [message], "seen": true }),
        "move_messages" => json!({ "message_ids": [message] }),
        "trash_messages" => json!({ "message_ids": [message] }),
        "save_view" => json!({ "name": "View", "query": "true" }),
        "save_folder" => json!({ "name": "Folder" }),
        "save_persona" => json!({
            "name": "New",
            "address": format!("{}@example.test", MessageIdentifier::new()),
            "script": "open;",
        }),
        "install_spam_engine" | "remove_spam_engine" => {
            json!({ "engine": "none", "version": "1" })
        }
        "configure_spam_engine" => json!({ "engine": "none", "enabled": true }),
        tool => panic!("{tool} is missing from the permission matrix"),
    }
}

/**
 * Tools that change something work only with the organize permission of an Owner or Member, and the
 * spam engines only for an Owner; every other tool works for everyone. What a token cannot use is not listed either.
 */
#[tokio::test]
async fn every_tool_respects_role_and_token_permission() {
    for role in [GlobalRole::Owner, GlobalRole::Member, GlobalRole::Viewer] {
        for permission in AccessTokenPermission::ALL {
            let fixture = Fixture::new().await;
            // A Viewer cannot own an organize token or a Persona from the start: both were
            // created before the demotion, the case in which a token must be narrowed.
            let first_role = if role == GlobalRole::Viewer {
                GlobalRole::Member
            } else {
                role
            };
            let user = fixture.account(first_role, MailAccess::All).await;
            let token = fixture.token(&user, permission).await;
            let creator = fixture.token(&user, AccessTokenPermission::Organize).await;
            let persona = fixture
                .read(
                    &creator,
                    "save_persona",
                    json!({ "name": "Bot", "address": "bot@example.test", "script": "open;" }),
                )
                .await["id"]
                .clone();
            if role != first_role {
                fixture
                    .application
                    .authorized(&fixture.owner)
                    .update_user(
                        user.id,
                        sandpost_application::UpdateAccount {
                            name: None,
                            password: None,
                            global_role: Some(role),
                            mail_access: None,
                            personal_filter: None,
                        },
                    )
                    .await
                    .unwrap();
            }
            let message = fixture
                .capture(concat!(
                    "Subject: Matrix\nMIME-Version: 1.0\n",
                    "Content-Type: multipart/mixed; boundary=b\n\n",
                    "--b\nContent-Type: text/plain\n\nbody\n",
                    "--b\nContent-Type: text/plain\n",
                    "Content-Disposition: attachment; filename=a.txt\n\na\n--b--\n",
                ))
                .await;
            let may_organize =
                role != GlobalRole::Viewer && permission == AccessTokenPermission::Organize;
            let mut usable = Vec::new();
            for tool in REGISTRY {
                let (allowed, refusal) = match tool.access {
                    Access::Read => (true, ""),
                    Access::Organize => (may_organize, "may only read"),
                    Access::Owner => (role == GlobalRole::Owner, "only access tokens of an Owner"),
                    Access::Administer if role == GlobalRole::Owner => {
                        (may_organize, "may only read")
                    }
                    Access::Administer => (false, "only access tokens of an Owner"),
                };
                let result = fixture
                    .call(&token, tool.name, arguments(tool.name, message, &persona))
                    .await;
                let case = format!("{} as {role:?} with {permission:?}", tool.name);
                match result {
                    Ok(_) => assert!(allowed, "{case} must be refused"),
                    // Allowed: this installation has no engine to administer.
                    Err(error) if allowed && tool.access == Access::Administer => {
                        assert!(error.contains("not found"), "{case}: {error}");
                    }
                    Err(error) => {
                        assert!(!allowed, "{case} failed: {error}");
                        assert!(error.contains(refusal), "{case}: {error}");
                    }
                }
                if allowed {
                    usable.push(json!(tool.name));
                }
            }
            let (_, _, body) = fixture
                .send(super::message(
                    &token.secret,
                    &json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" }),
                ))
                .await;
            let listed: Vec<_> = body["result"]["tools"]
                .as_array()
                .unwrap()
                .iter()
                .map(|tool| tool["name"].clone())
                .collect();
            assert_eq!(listed, usable, "{role:?} with {permission:?}");
        }
    }
}
