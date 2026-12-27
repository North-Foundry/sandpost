//! Shared fixture of the endpoint tests: a whole application behind the real HTTP routes.
use crate::router;
use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use http_body_util::BodyExt;
use sandpost_application::{
    Application, Instance, LinkCheckSettings, LoginRequest, MessageEvent, NewAccessTokenRequest,
    NewAccount, SessionUser, SetupRequest,
};
use sandpost_core::{
    AccessTokenIdentifier, AccessTokenPermission, GlobalRole, MailAccess, MessageIdentifier,
};
use sandpost_mime::{Envelope, RawMessage, normalize_mailbox};
use sandpost_storage::Storage;
use sandpost_storage_sqlite::SqliteStorage;
use serde_json::{Value, json};
use std::{path::PathBuf, sync::Arc};
use tokio::sync::broadcast;
use tower::ServiceExt;

mod access;
mod messages;
mod permissions;
mod protocol;
#[cfg(unix)]
mod spam;
mod waiting;

/// Password of every fixture account.
const PASSWORD: &str = "a fixture password";

/// A running application whose index follows storage, with its HTTP endpoint.
struct Fixture {
    application: Application,
    storage: Arc<dyn Storage>,
    router: Router,
    owner: SessionUser,
    directory: PathBuf,
    synchronization: tokio::task::JoinHandle<()>,
}

impl Drop for Fixture {
    /**
     * Stop indexing and remove the instance metadata.
     */
    fn drop(&mut self) {
        self.synchronization.abort();
        let _ = std::fs::remove_dir_all(&self.directory);
    }
}

/// An issued token.
struct Token {
    secret: String,
    identifier: AccessTokenIdentifier,
}

impl Fixture {
    /**
     * Set up an instance with its Owner.
     */
    async fn new() -> Self {
        let storage: Arc<dyn Storage> = Arc::new(SqliteStorage::memory().await.unwrap());
        let directory =
            std::env::temp_dir().join(format!("sandpost-mcp-{}", MessageIdentifier::new()));
        let instance = Instance::open(storage.clone(), directory.clone())
            .await
            .unwrap();
        let bootstrap_secret = instance.bootstrap_secret_for_startup().unwrap().unwrap();
        instance
            .setup(SetupRequest {
                bootstrap_secret,
                name: "Owner".into(),
                email: "owner@example.test".into(),
                password: PASSWORD.into(),
            })
            .await
            .unwrap();
        let owner = login(&instance, "owner@example.test").await;
        let (events, _) = broadcast::channel::<MessageEvent>(8);
        let application = Application::with_instance(storage.clone(), events, instance)
            .await
            .unwrap()
            .with_link_check_settings(LinkCheckSettings {
                allow_internal_addresses: true,
                ..LinkCheckSettings::default()
            });
        let search = application.search_coordinator().clone();
        let synchronization = tokio::spawn(async move {
            loop {
                search.catch_up().await.unwrap();
                tokio::time::sleep(std::time::Duration::from_millis(5)).await;
            }
        });
        Self {
            router: router(application.clone()),
            application,
            storage,
            owner,
            directory,
            synchronization,
        }
    }

    /**
     * Create an account of a role that can read all mail.
     */
    async fn account(&self, role: GlobalRole, mail_access: MailAccess) -> SessionUser {
        let email = format!("{}@example.test", MessageIdentifier::new());
        self.application
            .authorized(&self.owner)
            .create_user(NewAccount {
                name: "Account".into(),
                email: email.clone(),
                password: PASSWORD.into(),
                global_role: role,
                mail_access,
                personal_filter: None,
            })
            .await
            .unwrap();
        login(self.application.instance(), &email).await
    }

    /**
     * Issue a token for a user.
     */
    async fn token(&self, user: &SessionUser, permission: AccessTokenPermission) -> Token {
        let issued = self
            .application
            .authorized(user)
            .create_access_token(NewAccessTokenRequest {
                name: "Test".into(),
                permission,
                expires_in_days: None,
            })
            .await
            .unwrap();
        Token {
            secret: issued.secret,
            identifier: issued.access_token.identifier,
        }
    }

    /**
     * Issue the Owner's token that may organize.
     */
    async fn owner_token(&self) -> Token {
        self.token(&self.owner, AccessTokenPermission::Organize)
            .await
    }

    /**
     * Store a message without announcing it.
     */
    async fn store(&self, source: &str) -> MessageEvent {
        let message = RawMessage::new(source.replace('\n', "\r\n"))
            .envelope(
                Envelope::new().with_recipient(normalize_mailbox("ada@example.test").unwrap()),
            )
            .parse()
            .unwrap();
        MessageEvent {
            identifier: message.identifier,
            sequence: self.storage.insert_message(&message).await.unwrap(),
        }
    }

    /**
     * Capture a message as the SMTP server does: store it, then announce it.
     */
    async fn capture(&self, source: &str) -> MessageIdentifier {
        let event = self.store(source).await;
        let _ = self.application.publish_message(event.clone());
        event.identifier
    }

    /**
     * Send an HTTP request and return its status, headers and JSON body.
     */
    async fn send(&self, request: Request<Body>) -> (StatusCode, header::HeaderMap, Value) {
        send(&self.router, request).await
    }

    /**
     * Call a tool, returning its content blocks or its error message.
     */
    async fn call(&self, token: &Token, tool: &str, arguments: Value) -> Result<Value, String> {
        call(&self.router, &token.secret, tool, arguments).await
    }

    /**
     * Call a tool that returns JSON text.
     */
    async fn read(&self, token: &Token, tool: &str, arguments: Value) -> Value {
        let content = self.call(token, tool, arguments).await.unwrap();
        decoded(&content)
    }
}

/**
 * Sign in and return the session's user.
 */
async fn login(instance: &Instance, email: &str) -> SessionUser {
    instance
        .login(LoginRequest {
            email: email.into(),
            password: PASSWORD.into(),
            remember_me: false,
        })
        .await
        .unwrap()
        .user
}

/**
 * Decode the JSON of the first content block.
 */
fn decoded(content: &Value) -> Value {
    serde_json::from_str(content[0]["text"].as_str().unwrap()).unwrap()
}

/**
 * Build a protocol request as clients without sessions send it.
 */
fn message(secret: &str, body: &Value) -> Request<Body> {
    Request::post("/mcp")
        .header(header::AUTHORIZATION, format!("Bearer {secret}"))
        .header(header::HOST, "localhost:8025")
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::ACCEPT, "application/json, text/event-stream")
        .header("MCP-Protocol-Version", "2025-06-18")
        .body(Body::from(body.to_string()))
        .unwrap()
}

/**
 * Send a request to a router and collect its JSON body, null when it is not JSON.
 */
async fn send(router: &Router, request: Request<Body>) -> (StatusCode, header::HeaderMap, Value) {
    let response = router.clone().oneshot(request).await.unwrap();
    let (parts, body) = response.into_parts();
    let bytes = body.collect().await.unwrap().to_bytes();
    (
        parts.status,
        parts.headers,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

/**
 * Call a tool through a router.
 */
async fn call(
    router: &Router,
    secret: &str,
    tool: &str,
    arguments: Value,
) -> Result<Value, String> {
    let request = message(
        secret,
        &json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": { "name": tool, "arguments": arguments },
        }),
    );
    let (status, _, body) = send(router, request).await;
    if status != StatusCode::OK {
        return Err(format!("HTTP {status}"));
    }
    if let Some(error) = body.get("error") {
        return Err(error["message"].as_str().unwrap().to_owned());
    }
    let result = &body["result"];
    if result["isError"] == true {
        return Err(result["content"][0]["text"].as_str().unwrap().to_owned());
    }
    Ok(result["content"].clone())
}
