//! Access, engine reuse and failures of spam checks, with a shell script as the engine.
use crate::{
    Application, ApplicationError, AuthorizedApplication, MessageEvent, SessionUser,
    SpamCheckSettings, SpamEngineDetails, SpamEngineInstallation, SpamEngineRequest,
};
use sandpost_core::{
    GlobalRole, MailAccess, Message, MessageFacts, MessageIdentifier, UserIdentifier,
};
use sandpost_storage::{NewUser, SpamEngineConfiguration, Storage};
use sandpost_storage_sqlite::SqliteStorage;
use sha2::{Digest, Sha256};
use std::os::unix::fs::PermissionsExt;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::broadcast;

/// Answers every check with its process, the arguments it was started with and a low score.
const ENGINE: &str = r#"#!/bin/sh
case "$*" in
  *--validate*)
    echo "{\"type\":\"validation\",\"valid\":false,\"problems\":[\"$*\"]}"
    exit 0 ;;
esac
read -r greeting
echo '{"type":"ready","protocol":1,"engine":"fake","version":"1"}'
number=0
while read -r line; do
  case "$line" in
    '{"type":"check"'*)
      number=$((number + 1))
      echo "{\"type\":\"result\",\"id\":$number,\"score\":{\"value\":1.5,\"threshold\":5},\"findings\":[{\"name\":\"$$\",\"description\":\"$*\"}]}" ;;
  esac
done
"#;

const DESCRIPTOR: &str = r#"{"id":"fake","name":"Fake","version":"1","revision":1,"protocol":1,
    "score":{"kind":"points"},"command":["engine"],"default_rules":{"optional":true},
    "custom_rules":{"directory":"fake/rules","extensions":["cf"],"template":"examples"}}"#;

/// A temporary folder with a package, its catalog and everything installed from it.
struct Folder(PathBuf);

impl Folder {
    /**
     * Write a package whose program is the supplied script, extracted as `1-1`.
     */
    fn new(script: &str) -> Self {
        let folder =
            Self(std::env::temp_dir().join(format!("sandpost-{}", MessageIdentifier::new())));
        let package = folder.0.join("packages/fake/1-1");
        std::fs::create_dir_all(package.join("examples")).unwrap();
        std::fs::write(package.join("engine.json"), DESCRIPTOR).unwrap();
        std::fs::write(package.join("examples/local.cf"), "# example").unwrap();
        std::fs::write(package.join("engine"), script).unwrap();
        std::fs::set_permissions(package.join("engine"), PermissionsExt::from_mode(0o755)).unwrap();
        folder.describe(&[]);
        folder
    }

    /**
     * Write a catalog whose archive has the supplied content.
     */
    fn describe(&self, archive: &[u8]) {
        let sha256: String = Sha256::digest(archive)
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        let platform = format!(
            "{}-{}",
            std::env::consts::OS,
            std::env::consts::ARCH.replace("aarch64", "arm64")
        );
        let catalog = serde_json::json!({
            "format": 1,
            "engines": [{
                "id": "fake", "name": "Fake", "homepage": "https://example.test", "license": "MIT",
                "releases": [{
                    "version": "1", "revision": 1, "protocol": 1,
                    "archives": [{
                        "platform": platform, "url": "fake.tar.zst",
                        "sha256": sha256, "size": archive.len(),
                    }],
                }],
            }],
        });
        std::fs::write(self.0.join("fake.tar.zst"), archive).unwrap();
        std::fs::write(self.0.join("catalog.json"), catalog.to_string()).unwrap();
    }

    /**
     * Move the package into the catalog's archive, leaving nothing installed.
     */
    fn publish(self) -> Self {
        let mut archive = tar::Builder::new(Vec::new());
        archive
            .append_dir_all(".", self.0.join("packages/fake/1-1"))
            .unwrap();
        self.describe(&zstd::encode_all(&*archive.into_inner().unwrap(), 1).unwrap());
        std::fs::remove_dir_all(self.0.join("packages")).unwrap();
        self
    }

    /**
     * Describe this folder with a chosen idle time.
     */
    fn settings(&self, idle_timeout: Duration) -> SpamCheckSettings {
        SpamCheckSettings {
            idle_timeout,
            rules_root: Some(self.0.join("home")),
            catalog: Some(self.0.join("catalog.json")),
            ..SpamCheckSettings::new(self.0.join("packages"), self.0.join("state"))
        }
    }
}

impl Drop for Folder {
    /**
     * Remove the folder.
     */
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/**
 * Build an installation whose package is installed and enabled.
 */
async fn with_engine(
    folder: &Folder,
    idle_timeout: Duration,
) -> (Application, SessionUser, SessionUser, MessageIdentifier) {
    let installation = installation(Some(folder.settings(idle_timeout))).await;
    save(&installation.0, "fake", true).await;
    installation
}

/**
 * Record a package as installed, turned on or off.
 */
async fn save(application: &Application, identifier: &str, enabled: bool) {
    let configuration = SpamEngineConfiguration {
        identifier: identifier.into(),
        enabled,
        default_rules: true,
        release: Some("1-1".into()),
    };
    let storage = &application.storage;
    storage.save_spam_engine(&configuration).await.unwrap();
}

/**
 * Build an application with one captured message, an Owner and a Member without scopes.
 */
async fn installation(
    settings: Option<SpamCheckSettings>,
) -> (Application, SessionUser, SessionUser, MessageIdentifier) {
    let storage: Arc<dyn Storage> = Arc::new(SqliteStorage::memory().await.unwrap());
    let mut sessions = Vec::new();
    for (role, mail_access) in [
        (GlobalRole::Owner, MailAccess::All),
        (GlobalRole::Member, MailAccess::Scoped),
    ] {
        let user = storage
            .create_user(&NewUser {
                name: format!("{role:?}"),
                email: format!("{}@example.test", UserIdentifier::new()),
                password_hash: "hash".into(),
                global_role: role,
                mail_access,
                personal_filter: None,
            })
            .await
            .unwrap();
        sessions.push(SessionUser {
            id: user.identifier,
            name: user.name,
            email: user.email,
            role: user.global_role,
        });
    }
    let identifier = MessageIdentifier::new();
    storage
        .insert_message(&Message {
            identifier,
            facts: MessageFacts::default(),
            raw_message: b"Subject: Hello\r\n\r\nHello\r\n".to_vec(),
            attachments: Vec::new(),
        })
        .await
        .unwrap();
    let (events, _) = broadcast::channel::<MessageEvent>(16);
    let application = Application::new(storage, events)
        .await
        .unwrap()
        .with_spam_check_settings(settings);
    let member = sessions.pop().unwrap();
    (application, sessions.pop().unwrap(), member, identifier)
}

/**
 * Readers get the engine's own numbers; users who cannot read the message get nothing.
 */
#[tokio::test]
async fn reports_to_readers_only() {
    let folder = Folder::new(ENGINE);
    let (application, owner, member, message) = with_engine(&folder, Duration::from_secs(60)).await;
    let check = application
        .authorized(&owner)
        .check_message_spam(message, "fake")
        .await
        .unwrap();
    let engine = check.engine;
    assert_eq!((engine.name.as_str(), engine.custom_rules), ("Fake", false));
    let score = check.report.score.unwrap();
    assert_eq!((score.value, score.threshold), (1.5, Some(5.0)));
    let refused = application
        .authorized(&member)
        .check_message_spam(message, "fake")
        .await;
    assert!(matches!(
        refused,
        Err(ApplicationError::NotFound | ApplicationError::Forbidden)
    ));
}

/**
 * An unused engine stops, and the next check starts another.
 */
#[tokio::test]
async fn stops_an_idle_engine() {
    let folder = Folder::new(ENGINE);
    let (application, owner, _, message) = with_engine(&folder, Duration::from_millis(300)).await;
    let reader = application.authorized(&owner);
    let mut processes = Vec::new();
    for pause in [0, 0, 1500] {
        tokio::time::sleep(Duration::from_millis(pause)).await;
        let check = reader.check_message_spam(message, "fake").await.unwrap();
        processes.push(check.report.findings[0].name.clone());
    }
    assert_eq!(processes[0], processes[1]);
    assert_ne!(processes[1], processes[2]);
}

/**
 * Every engine turned on checks the message with a process of its own; one turned off, one that is
 * broken and one that changes leave the others alone.
 */
#[tokio::test]
async fn enabled_engines_check_independently() {
    let folder = Folder::new(ENGINE);
    let (application, owner, member, message) = with_engine(&folder, Duration::from_secs(60)).await;
    for (identifier, script) in [("broken", "#!/bin/sh\nexit 1\n"), ("second", ENGINE)] {
        let package = folder.0.join("packages").join(identifier).join("1-1");
        std::fs::create_dir_all(&package).unwrap();
        let descriptor = DESCRIPTOR
            .replace("\"fake\"", &format!("\"{identifier}\""))
            .replace("Fake", identifier);
        std::fs::write(package.join("engine.json"), descriptor).unwrap();
        let script = script.replace("fake", identifier);
        std::fs::write(package.join("engine"), script).unwrap();
        std::fs::set_permissions(package.join("engine"), PermissionsExt::from_mode(0o755)).unwrap();
        save(&application, identifier, true).await;
    }
    let reader = application.authorized(&owner);
    let engines = reader.message_spam_engines(message).await.unwrap();
    let names: Vec<_> = engines.iter().map(|engine| engine.name.as_str()).collect();
    assert_eq!(names, ["broken", "Fake", "second"]);
    let (broken, first, second) = tokio::join!(
        reader.check_message_spam(message, "broken"),
        reader.check_message_spam(message, "fake"),
        reader.check_message_spam(message, "second"),
    );
    assert!(matches!(broken, Err(ApplicationError::SpamCheck(_))));
    let process = |check: crate::SpamCheck| check.report.findings[0].name.clone();
    let (first, second) = (process(first.unwrap()), process(second.unwrap()));
    assert_ne!(first, second);

    save(&application, "second", false).await;
    let refused = reader.check_message_spam(message, "second").await;
    assert!(matches!(refused, Err(ApplicationError::NotFound)));
    let again = reader.check_message_spam(message, "fake").await.unwrap();
    assert_eq!(process(again), first);
    let hidden = application.authorized(&member);
    assert!(hidden.message_spam_engines(message).await.is_err());
}

/**
 * Without an engine there is no report, while a broken one is an error that hides its details.
 */
#[tokio::test]
async fn tells_a_missing_engine_from_a_broken_one() {
    let (application, owner, _, message) = installation(None).await;
    let reader = application.authorized(&owner);
    assert_eq!(reader.message_spam_engines(message).await.unwrap(), []);
    let missing = reader.check_message_spam(message, "fake").await;
    assert!(matches!(missing, Err(ApplicationError::NotFound)));
    let folder = Folder::new("#!/bin/sh\necho 'cannot read /private/folder' >&2\nexit 1\n");
    let (application, owner, _, message) = with_engine(&folder, Duration::from_secs(60)).await;
    let error = application
        .authorized(&owner)
        .check_message_spam(message, "fake")
        .await
        .unwrap_err();
    assert!(matches!(error, ApplicationError::SpamCheck(_)));
    assert_eq!(error.to_string(), "spam check unavailable");
}

/**
 * Wait until an installation has succeeded or failed.
 */
async fn finished(owner: &AuthorizedApplication) -> SpamEngineDetails {
    for _ in 0..500 {
        let engine = owner.list_spam_engines().await.unwrap().remove(0);
        if matches!(
            engine.installation,
            None | Some(SpamEngineInstallation::Failed { .. })
        ) {
            return engine;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    panic!("the installation did not finish");
}

/**
 * An Owner downloads an engine, chooses its rules and removes it; the user's own rules stay.
 */
#[tokio::test]
async fn owners_install_configure_and_remove_an_engine() {
    let folder = Folder::new(ENGINE).publish();
    let (application, owner, member, message) =
        installation(Some(folder.settings(Duration::from_secs(60)))).await;
    let refused = application.authorized(&member).list_spam_engines().await;
    assert!(matches!(refused, Err(ApplicationError::Forbidden)));
    let owner = application.authorized(&owner);
    let listed = &owner.list_spam_engines().await.unwrap()[0];
    assert!(listed.installed.is_none() && listed.rules.is_none() && !listed.enabled);

    owner.install_spam_engine("fake").await.unwrap();
    let installed = finished(&owner).await;
    assert_eq!(installed.installation, None);
    assert_eq!(installed.installed.unwrap().version, "1");
    assert!(installed.enabled && installed.default_rules && installed.default_rules_optional);
    let rules = installed.rules.unwrap();
    assert_eq!(rules.directory, folder.0.join("home/fake/rules"));
    assert_eq!(rules.files, ["local.cf"]);
    let check = owner.check_message_spam(message, "fake").await.unwrap();
    assert!(!check.engine.custom_rules);
    std::fs::write(rules.directory.join("local.cf"), "mine").unwrap();

    for default_rules in [true, false] {
        let request = SpamEngineRequest {
            enabled: true,
            default_rules,
        };
        owner.update_spam_engine("fake", request).await.unwrap();
        let check = owner.check_message_spam(message, "fake").await.unwrap();
        let engine = check.engine;
        assert!(engine.custom_rules);
        assert_eq!(engine.default_rules, default_rules);
        let findings = check.report.findings;
        let arguments = findings[0].description.as_deref().unwrap();
        let validation = owner.validate_spam_engine_rules("fake").await.unwrap();
        assert!(!validation.valid);
        for arguments in [arguments, &validation.problems[0]] {
            assert_eq!(
                arguments.contains("--without-default-rules"),
                !default_rules
            );
        }
    }

    let removed = owner.remove_spam_engine("fake").await.unwrap();
    assert!(removed.installed.is_none() && !removed.enabled);
    assert_eq!(owner.message_spam_engines(message).await.unwrap(), []);
    owner.install_spam_engine("fake").await.unwrap();
    let again = finished(&owner).await;
    assert!(again.enabled && !again.default_rules);
    let rule = std::fs::read_to_string(rules.directory.join("local.cf")).unwrap();
    assert_eq!(rule, "mine");
}

/**
 * A newer catalog offers updates but never takes away what is installed; an older one offers nothing.
 */
#[tokio::test]
async fn installed_engines_outlive_the_catalog() {
    let folder = Folder::new(ENGINE).publish();
    let (application, owner, _, message) =
        installation(Some(folder.settings(Duration::from_secs(60)))).await;
    let runtime = application.spam_checks.clone().unwrap();
    let owner = application.authorized(&owner);
    owner.install_spam_engine("fake").await.unwrap();
    let installed = finished(&owner).await;
    assert!(installed.available.is_none());

    let mut catalog = sandpost_spam_check::Catalog::load(&folder.0.join("catalog.json"))
        .await
        .unwrap();
    for (version, offered) in [("2", true), ("0.9", false)] {
        catalog.engines[0].releases[0].version = version.into();
        runtime.use_latest_catalog(catalog.clone());
        let engine = owner.list_spam_engines().await.unwrap().remove(0);
        assert_eq!(engine.available.is_some(), offered);
        assert_eq!(engine.installed, installed.installed);
    }

    catalog.engines.clear();
    runtime.use_latest_catalog(catalog);
    let kept = owner.list_spam_engines().await.unwrap().remove(0);
    assert_eq!((kept.name.as_str(), kept.enabled), ("Fake", true));
    assert_eq!(kept.installed, installed.installed);
    assert!(kept.available.is_none() && kept.rules.is_some());
    owner.check_message_spam(message, "fake").await.unwrap();
    owner.install_spam_engine("fake").await.unwrap();
    let request = SpamEngineRequest {
        enabled: false,
        default_rules: true,
    };
    let disabled = owner.update_spam_engine("fake", request).await.unwrap();
    assert!(!disabled.enabled);
    let removed = owner.remove_spam_engine("fake").await.unwrap();
    assert!(removed.name == "Fake" && removed.installed.is_none());
    assert!(owner.list_spam_engines().await.unwrap().is_empty());
}

/**
 * An engine that does not start, or an altered archive, leaves nothing installed and says why.
 */
#[tokio::test]
async fn a_failed_installation_leaves_nothing_behind() {
    for (script, altered, expected) in [
        ("#!/bin/sh\nexit 1\n", false, "start"),
        (ENGINE, true, "integrity"),
    ] {
        let folder = Folder::new(script).publish();
        if altered {
            let archive = folder.0.join("fake.tar.zst");
            let mut bytes = std::fs::read(&archive).unwrap();
            bytes[0] ^= 1;
            std::fs::write(archive, bytes).unwrap();
        }
        let (application, owner, _, _) =
            installation(Some(folder.settings(Duration::from_secs(60)))).await;
        let owner = application.authorized(&owner);
        owner.install_spam_engine("fake").await.unwrap();
        let failed = finished(&owner).await;
        assert_eq!(
            failed.installation,
            Some(SpamEngineInstallation::Failed { reason: expected })
        );
        assert!(failed.installed.is_none() && !failed.enabled);
        assert!(!folder.0.join("packages/fake/1-1").exists());
    }
}
