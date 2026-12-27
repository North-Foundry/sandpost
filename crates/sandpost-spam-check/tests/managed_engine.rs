//! Managed engines against the stand-in from `examples/fake_engine.rs`, and optionally a real one.
use sandpost_spam_check::{
    EngineSettings, ManagedEngine, ScoreKind, SpamCheckError, SpamDirection, SpamReport,
};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

/// Distinguishes the folders of tests running at the same time.
static NEXT_FOLDER: AtomicUsize = AtomicUsize::new(0);

/// A temporary folder removed at the end of a test.
struct Folder(PathBuf);

impl Folder {
    /**
     * Create an empty folder whose path has a space and an accent.
     */
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!(
            "sandpost spàm {} {}",
            std::process::id(),
            NEXT_FOLDER.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&path).expect("temporary folder");
        Self(path)
    }
}

impl Drop for Folder {
    /**
     * Remove the folder, ignoring files a dying process may still hold on Windows.
     */
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/**
 * Write a descriptor with the supplied protocol and program.
 */
fn write_descriptor(package: &Path, protocol: u32, program: &str) {
    std::fs::write(
        package.join("engine.json"),
        serde_json::json!({
            "id": "fake", "name": "Fake", "version": "1.2", "revision": 1, "protocol": protocol,
            "score": { "kind": "points", "spam_direction": "lower" }, "command": [program],
            "custom_rules": { "directory": "fake/rules", "extensions": ["cf"], "layers": true },
        })
        .to_string(),
    )
    .expect("descriptor");
}

/**
 * Package the stand-in engine, which Cargo builds beside this test, with a short time limit.
 */
async fn fake_engine(folder: &Folder) -> ManagedEngine {
    let program = format!("fake_engine{}", std::env::consts::EXE_SUFFIX);
    let built = std::env::current_exe().expect("test program");
    // How deep a test program is inside the target folder depends on the version of Cargo.
    let example = built
        .ancestors()
        .map(|folder| folder.join("examples").join(&program))
        .find(|path| path.is_file())
        .expect("fake engine built by Cargo");
    std::fs::copy(example, folder.0.join(&program)).expect("fake engine");
    write_descriptor(&folder.0, 1, &program);
    let mut settings = EngineSettings::new(folder.0.clone(), folder.0.join("state"));
    settings.check_timeout = Duration::from_secs(2);
    settings.rules_root = Some(folder.0.join("home"));
    ManagedEngine::load(settings).await.expect("engine")
}

/**
 * Return the process that produced a report of the stand-in engine.
 */
fn process(report: &SpamReport) -> String {
    report.findings[0].description.clone().expect("process")
}

/**
 * An inverted scale is reported as it is, and one process serves several messages.
 */
#[tokio::test]
async fn reports_the_engine_scale_and_reuses_the_process() {
    let folder = Folder::new();
    let engine = fake_engine(&folder).await;
    assert_eq!(engine.descriptor().score.kind, ScoreKind::Points);
    assert_eq!(
        engine.descriptor().score.spam_direction,
        SpamDirection::Lower
    );
    let clean = engine.check(b"hello").await.expect("clean");
    let spam = engine.check(b"spam").await.expect("spam");
    let score = spam.score.expect("score");
    assert_eq!(clean.score.expect("score").value, 9.0);
    assert_eq!((score.value, score.threshold), (1.0, Some(3.0)));
    assert_eq!((score.minimum, score.maximum), (Some(1.0), Some(10.0)));
    assert_eq!(process(&clean), process(&spam));
    let verdict = engine.check(b"verdict").await.expect("verdict only");
    assert!(verdict.score.is_none() && verdict.engine_verdict.expect("verdict").is_spam);
    engine.stop().await;
    let restarted = engine.check(b"hello").await.expect("after a stop");
    assert_ne!(process(&clean), process(&restarted));
}

/**
 * A change to the user's rules restarts the engine; other files do not.
 */
#[tokio::test]
async fn reads_changed_rules_at_the_next_check() {
    let folder = Folder::new();
    let engine = fake_engine(&folder).await;
    let rules = folder.0.join("home/fake/rules");
    let without_rules = engine.check(b"hello").await.expect("without rules");
    assert!(!engine.has_custom_rules().await);
    std::fs::create_dir_all(&rules).expect("rules folder");
    std::fs::write(rules.join("notes.txt"), "not a rule").expect("notes");
    let unchanged = engine.check(b"hello").await.expect("unchanged");
    assert_eq!(process(&without_rules), process(&unchanged));
    std::fs::write(rules.join("local.cf"), "rule").expect("rule");
    let changed = engine.check(b"hello").await.expect("changed");
    assert_ne!(process(&unchanged), process(&changed));
    assert!(engine.has_custom_rules().await);
}

/**
 * Rules go from every version to one alone, and a change at any level restarts the engine.
 */
#[tokio::test]
async fn rules_can_be_for_some_versions_only() {
    let folder = Folder::new();
    let engine = fake_engine(&folder).await;
    let rules = folder.0.join("home/fake/rules");
    engine.create_custom_rules().await.expect("rules folders");
    std::fs::create_dir_all(rules.join("2")).expect("another version");
    std::fs::write(rules.join("2/local.cf"), "rule").expect("rule");
    assert!(!engine.has_custom_rules().await);
    let mut previous = process(&engine.check(b"hello").await.expect("without rules"));
    for (level, directory) in [rules.clone(), rules.join("1"), rules.join("1.2")]
        .iter()
        .enumerate()
    {
        let file = directory.join("local.cf");
        std::fs::write(&file, "rule").expect("rule");
        let levels = engine.custom_rules().await;
        assert_eq!(levels.len(), 3);
        assert_eq!(&levels[level].0.directory, directory);
        assert_eq!(levels[level].1, [file]);
        let current = process(&engine.check(b"hello").await.expect("changed rules"));
        assert_ne!(current, previous);
        previous = current;
    }
    let versions = engine.custom_rules().await.into_iter();
    let versions: Vec<_> = versions.map(|(level, _)| level.version).collect();
    assert_eq!(versions, [None, Some("1".into()), Some("1.2".into())]);
}

/**
 * Every way an engine can fail is an error, and the next message gets a working engine.
 */
#[tokio::test]
async fn recovers_from_a_failing_engine() {
    let folder = Folder::new();
    let engine = fake_engine(&folder).await;
    let error = engine.check(b"crash").await.expect_err("crash");
    assert!(
        matches!(&error, SpamCheckError::Stopped(reason) if reason.contains("the fake engine crashed")),
        "{error}"
    );
    engine.check(b"hello").await.expect("after a crash");
    for message in [b"garbage".as_slice(), b"empty", b"endless"] {
        let error = engine.check(message).await.expect_err("invalid answer");
        assert!(matches!(error, SpamCheckError::InvalidAnswer(_)), "{error}");
        engine.check(b"hello").await.expect("after a bad answer");
    }
    let error = engine.check(b"hang").await.expect_err("hang");
    assert!(matches!(error, SpamCheckError::Timeout(_)), "{error}");
    engine.check(b"hello").await.expect("after a timeout");
}

/**
 * A message the engine declines is an error that keeps the process.
 */
#[tokio::test]
async fn keeps_the_process_after_a_rejected_message() {
    let folder = Folder::new();
    let engine = fake_engine(&folder).await;
    let before = engine.check(b"hello").await.expect("before");
    let error = engine.check(b"reject").await.expect_err("rejected");
    assert!(matches!(&error, SpamCheckError::Rejected(reason) if reason == "not today"));
    let after = engine.check(b"hello").await.expect("after");
    assert_eq!(process(&before), process(&after));
}

/**
 * A caller that stops waiting never leaves its answer to the next one.
 */
#[tokio::test]
async fn an_abandoned_check_does_not_disturb_the_next() {
    let folder = Folder::new();
    let engine = fake_engine(&folder).await;
    engine.check(b"hello").await.expect("started");
    let abandoned = tokio::time::timeout(Duration::from_millis(100), engine.check(b"hang")).await;
    assert!(abandoned.is_err());
    let next = engine.check(b"spam").await.expect("next");
    assert_eq!(next.score.expect("score").value, 1.0);
}

/**
 * Checks requested together all get their own answer.
 */
#[tokio::test]
async fn concurrent_checks_take_turns() {
    let folder = Folder::new();
    let engine = fake_engine(&folder).await;
    let (clean, spam, other) = tokio::join!(
        engine.check(b"hello"),
        engine.check(b"spam"),
        engine.check(b"hello")
    );
    let value = |report: Result<SpamReport, SpamCheckError>| {
        report.expect("report").score.expect("score").value
    };
    assert_eq!((value(clean), value(spam), value(other)), (9.0, 1.0, 9.0));
}

/**
 * Problems in the user's rules reach the caller.
 */
#[tokio::test]
async fn reports_rule_problems() {
    let folder = Folder::new();
    let validation = fake_engine(&folder)
        .await
        .validate_rules()
        .await
        .expect("validation");
    assert!(!validation.valid);
    assert_eq!(validation.problems, ["line 3: unknown rule"]);
}

/**
 * Packages for a newer Sandpost, or naming a program elsewhere, are refused before starting.
 */
#[tokio::test]
async fn refuses_unusable_packages() {
    let folder = Folder::new();
    let load = || {
        ManagedEngine::load(EngineSettings::new(
            folder.0.clone(),
            folder.0.join("state"),
        ))
    };
    assert!(matches!(
        load().await.err(),
        Some(SpamCheckError::InvalidPackage(_))
    ));
    write_descriptor(&folder.0, 2, "engine");
    assert!(matches!(
        load().await.err(),
        Some(SpamCheckError::UnsupportedProtocol(2))
    ));
    for program in ["", "/bin/sh", "../engine"] {
        write_descriptor(&folder.0, 1, program);
        assert!(
            matches!(load().await.err(), Some(SpamCheckError::InvalidPackage(_))),
            "{program}"
        );
    }
    write_descriptor(&folder.0, 1, "missing");
    let error = load().await.expect("engine").check(b"hello").await;
    assert!(matches!(error, Err(SpamCheckError::Start(_))));
}

/**
 * The SpamAssassin package named by `SANDPOST_SPAM_ENGINE_PACKAGE` checks messages and rules.
 */
#[tokio::test]
#[ignore = "needs an extracted SpamAssassin package"]
async fn checks_with_spamassassin() {
    let package = std::env::var_os("SANDPOST_SPAM_ENGINE_PACKAGE").expect("package");
    let folder = Folder::new();
    let rules = folder.0.join("rules");
    std::fs::create_dir_all(&rules).expect("rules folder");
    std::fs::write(rules.join("local.cf"), "required_score 7\n").expect("rules");
    let mut settings = EngineSettings::new(package.into(), folder.0.join("state"));
    settings.rules = Some(rules.clone());
    let engine = ManagedEngine::load(settings).await.expect("engine");
    let sample = "From: a@example.test\r\nTo: b@example.test\r\nSubject: Sample\r\n\r\n\
        XJS*C4JDBQADN1.NSBN3*2IDNEN*GTUBE-STANDARD-ANTI-UBE-TEST-EMAIL*C.34X\r\n";
    let report = engine.check(sample.as_bytes()).await.expect("report");
    assert!(report.engine_verdict.expect("verdict").is_spam);
    assert_eq!(report.score.expect("score").threshold, Some(7.0));
    assert!(
        report
            .findings
            .iter()
            .any(|finding| finding.name == "GTUBE")
    );
    assert!(engine.validate_rules().await.expect("valid rules").valid);
    let version = engine.descriptor().version.clone();
    for (directory, threshold) in [("4", 8.0), (version.as_str(), 9.0)] {
        let rule = format!("required_score {threshold}\n");
        std::fs::create_dir_all(rules.join(directory)).expect("rules folder");
        std::fs::write(rules.join(directory).join("local.cf"), rule).expect("rules");
        let report = engine.check(sample.as_bytes()).await.expect("report");
        assert_eq!(report.score.expect("score").threshold, Some(threshold));
    }
    std::fs::write(rules.join("local.cf"), "scroe GTUBE 1\n").expect("rules");
    let validation = engine.validate_rules().await.expect("invalid rules");
    assert!(!validation.valid && validation.problems[0].contains("scroe"));
    engine.stop().await;
}
