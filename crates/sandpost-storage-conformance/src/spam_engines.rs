//! Spam engine configuration conformance checks.
use sandpost_storage::{SpamEngineConfiguration, Storage};

use crate::ConformanceFailure;
use crate::support::{unique_token, unwrap_storage, verify_equal};

const CHECK: &str = "spam_engines";

/**
 * Verify that engines are listed by identifier and that saving one replaces only that one.
 */
pub async fn spam_engines(storage: &dyn Storage) -> Result<(), ConformanceFailure> {
    let prefix = format!("engine-{}", unique_token());
    let first = SpamEngineConfiguration {
        identifier: format!("{prefix}-a"),
        enabled: true,
        default_rules: false,
        release: Some("4.0.3-1".to_owned()),
    };
    let second = SpamEngineConfiguration {
        identifier: format!("{prefix}-b"),
        enabled: false,
        default_rules: true,
        release: None,
    };
    let replaced = SpamEngineConfiguration {
        enabled: false,
        default_rules: true,
        release: None,
        ..first.clone()
    };
    for configuration in [&second, &first, &replaced] {
        unwrap_storage(CHECK, "save", storage.save_spam_engine(configuration).await)?;
        let stored = unwrap_storage(CHECK, "list", storage.list_spam_engines().await)?;
        verify_equal(
            CHECK,
            "saved configuration",
            stored
                .into_iter()
                .find(|stored| stored.identifier == configuration.identifier),
            Some(configuration.clone()),
        )?;
    }
    let mut stored = unwrap_storage(CHECK, "list", storage.list_spam_engines().await)?;
    stored.retain(|configuration| configuration.identifier.starts_with(&prefix));
    verify_equal(
        CHECK,
        "engines by identifier",
        stored,
        vec![replaced, second],
    )
}
