//! The spam check with small scripts in place of real engines.
use super::*;
use sandpost_application::SpamCheckSettings;
use sandpost_storage::SpamEngineConfiguration;
use std::os::unix::fs::PermissionsExt;

/// Accepts any rules and gives every message the same low score, on a scale where low means spam.
const WORKING: &str = r#"#!/bin/sh
case "$*" in
  *--validate*) echo '{"type":"validation","valid":true,"problems":[]}'; exit 0 ;;
esac
read -r greeting
echo '{"type":"ready","protocol":1,"engine":"works","version":"1"}'
while read -r line; do
  case "$line" in
    '{"type":"check"'*)
      echo '{"type":"result","id":1,"score":{"value":1.5,"threshold":5},"findings":[{"name":"MISSING_DATE","score":1.5}]}' ;;
  esac
done
"#;

/**
 * Write an installed package whose program is the supplied script.
 */
fn write_package(fixture: &Fixture, identifier: &str, version: &str, script: &str) {
    let package = fixture
        .directory
        .join("packages")
        .join(identifier)
        .join(format!("{version}-1"));
    std::fs::create_dir_all(&package).unwrap();
    let descriptor = json!({
        "id": identifier, "name": identifier, "version": version, "revision": 1, "protocol": 1,
        "score": { "kind": "points", "spam_direction": "lower" }, "command": ["engine"],
    });
    std::fs::write(package.join("engine.json"), descriptor.to_string()).unwrap();
    std::fs::write(package.join("engine"), script).unwrap();
    std::fs::set_permissions(package.join("engine"), PermissionsExt::from_mode(0o755)).unwrap();
}

/**
 * Record which installed package an engine uses.
 */
async fn save_engine(fixture: &Fixture, identifier: &str, enabled: bool) {
    let configuration = SpamEngineConfiguration {
        identifier: identifier.into(),
        enabled,
        default_rules: true,
        release: Some("1-1".into()),
    };
    let saved = fixture.storage.save_spam_engine(&configuration).await;
    saved.unwrap();
}

/**
 * Each engine answers on its own scale, a broken one does not hide the others, and only mail the
 * Owner can read is checked.
 */
#[tokio::test]
async fn every_enabled_engine_reports_its_own_score() {
    let mut fixture = Fixture::new().await;
    for (identifier, script, enabled) in [
        ("works", WORKING, true),
        ("broken", "#!/bin/sh\nexit 1\n", true),
        ("off", WORKING, false),
    ] {
        write_package(&fixture, identifier, "1", script);
        save_engine(&fixture, identifier, enabled).await;
    }
    let packages = fixture.directory.join("packages");
    let settings = SpamCheckSettings::new(packages, fixture.directory.join("state"));
    let application = fixture.application.clone();
    fixture.router = router(application.with_spam_check_settings(Some(settings)));

    let token = fixture
        .token(&fixture.owner, AccessTokenPermission::Read)
        .await;
    let message = fixture.capture("Subject: Offer\n\nbody").await;
    let result = fixture
        .read(
            &token,
            "check_message_spam",
            json!({ "message_id": message }),
        )
        .await;
    assert!(result["notice"].as_str().unwrap().contains("as data"));
    let engines = result["engines"].as_array().unwrap();
    assert_eq!(engines.len(), 2, "{result}");
    assert_eq!(engines[0]["id"], "broken");
    assert!(engines[0]["error"].as_str().unwrap().contains("try again"));
    assert!(engines[0]["score"].is_null());
    assert_eq!(engines[1]["name"], "works");
    assert_eq!(engines[1]["version"], "1");
    assert_eq!(engines[1]["scale"]["spam_direction"], "lower");
    assert_eq!(engines[1]["score"]["value"], 1.5);
    assert_eq!(engines[1]["score"]["threshold"], 5.0);
    assert_eq!(engines[1]["findings"][0]["name"], "MISSING_DATE");

    let unknown = json!({ "message_id": MessageIdentifier::new() });
    let error = fixture
        .call(&token, "check_message_spam", unknown)
        .await
        .unwrap_err();
    assert!(error.contains("not found"), "{error}");
}

/**
 * An Owner's agent chooses, turns off and removes versions, changing only what it names, and learns
 * why a download failed.
 */
#[tokio::test]
async fn an_owner_administers_versions_of_an_engine() {
    let mut fixture = Fixture::new().await;
    for version in ["1", "2"] {
        write_package(&fixture, "works", version, WORKING);
    }
    save_engine(&fixture, "works", true).await;
    let platform = format!(
        "{}-{}",
        std::env::consts::OS,
        std::env::consts::ARCH.replace("aarch64", "arm64")
    );
    // The archive of version 3 does not exist.
    let catalog = json!({ "format": 1, "engines": [{
        "id": "works", "name": "works", "homepage": "https://example.test", "license": "MIT",
        "releases": [{ "version": "3", "revision": 1, "protocol": 1, "archives": [{
            "platform": platform, "url": "missing.tar.zst", "sha256": "00", "size": 1,
        }] }],
    }] });
    let catalog_path = fixture.directory.join("catalog.json");
    std::fs::write(&catalog_path, catalog.to_string()).unwrap();
    let settings = SpamCheckSettings {
        catalog: Some(catalog_path),
        ..SpamCheckSettings::new(
            fixture.directory.join("packages"),
            fixture.directory.join("state"),
        )
    };
    let application = fixture.application.clone();
    fixture.router = router(application.with_spam_check_settings(Some(settings)));
    let token = fixture.owner_token().await;

    let listed = fixture.read(&token, "list_spam_engines", json!({})).await;
    assert_eq!(listed["engines"][0]["version"], "1");
    assert_eq!(listed["engines"][0]["versions"][0]["version"], "3");

    let version = json!({ "engine": "works", "version": "3" });
    let error = fixture
        .call(&token, "install_spam_engine", version)
        .await
        .unwrap_err();
    assert!(error.contains("installation failed"), "{error}");

    let off = json!({ "engine": "works", "enabled": false });
    let engine = fixture.read(&token, "configure_spam_engine", off).await;
    assert_eq!(
        (&engine["enabled"], &engine["version"]),
        (&json!(false), &json!("1"))
    );
    let version = json!({ "engine": "works", "version": "2" });
    let engine = fixture
        .read(&token, "configure_spam_engine", version.clone())
        .await;
    assert_eq!(
        (&engine["enabled"], &engine["version"]),
        (&json!(false), &json!("2"))
    );

    let engine = fixture.read(&token, "remove_spam_engine", version).await;
    assert_eq!(engine["version"], "1");
    for unknown in [
        json!({ "engine": "works", "version": "9" }),
        json!({ "engine": "other", "version": "1" }),
    ] {
        let error = fixture
            .call(&token, "install_spam_engine", unknown)
            .await
            .unwrap_err();
        assert!(error.contains("not found"), "{error}");
    }
}
