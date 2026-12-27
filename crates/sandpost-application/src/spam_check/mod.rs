//! Spam engines of the installation and their evaluation of authorized messages.

use crate::{Application, ApplicationError, AuthorizedApplication, authorization};
use sandpost_core::MessageIdentifier;
pub use sandpost_spam_check::SpamCheckError;
use sandpost_spam_check::{
    Catalog, EngineSettings, InstallError, ManagedEngine, ScoreDescriptor, SpamReport,
};
use sandpost_storage::{SpamEngineConfiguration, Storage};
use serde::Serialize;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex as SynchronousMutex, PoisonError, RwLock};
use std::time::Duration;
use tokio::sync::{Mutex, OnceCell};

mod administration;
#[cfg(all(test, unix))]
mod tests;

pub use administration::{
    SpamEngineDetails, SpamEngineInstallation, SpamEnginePackage, SpamEngineRequest,
    SpamEngineRules, SpamEngineRulesValidation, SpamEngineVersion,
};

/// Where engines and their files are.
#[derive(Debug, Clone)]
pub struct SpamCheckSettings {
    /// Installed packages, in one folder per engine and release.
    pub packages: PathBuf,
    /// Writable files of the engines, in one folder per engine and version.
    pub state: PathBuf,
    /// Folder with the user's own rules of every engine; without one, engines use only theirs.
    pub rules_root: Option<PathBuf>,
    /// A catalog that replaces the published ones.
    pub catalog: Option<PathBuf>,
    /// Whether to look for a newer catalog on the network; off unless the host turns it on.
    pub catalog_updates: bool,
    /// How long an unused engine keeps running; it occupies memory and restarts on demand.
    pub idle_timeout: Duration,
}

impl SpamCheckSettings {
    /**
     * Create settings that stop engines after ten minutes without checks.
     */
    pub fn new(packages: PathBuf, state: PathBuf) -> Self {
        Self {
            packages,
            state,
            rules_root: None,
            catalog: None,
            catalog_updates: false,
            idle_timeout: Duration::from_secs(600),
        }
    }
}

/// An engine that is turned on, named before it has checked anything.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ActiveSpamEngine {
    #[serde(rename = "id")]
    pub identifier: String,
    pub name: String,
    pub version: String,
}

/// One engine's answer about one message.
#[derive(Debug, Clone, Serialize)]
pub struct SpamCheck {
    pub engine: SpamEngine,
    pub report: SpamReport,
}

/// The engine behind a report and how to read its score.
#[derive(Debug, Clone, Serialize)]
pub struct SpamEngine {
    #[serde(rename = "id")]
    pub identifier: String,
    pub name: String,
    pub version: String,
    pub score: ScoreDescriptor,
    /// Whether the user's own rules took part.
    pub custom_rules: bool,
    /// Whether the engine's own rules took part.
    pub default_rules: bool,
}

/// Held while a package or a configuration changes.
type ChangeLock = Arc<Mutex<()>>;

/// The engines of the installation, shared by every transport.
pub(crate) struct SpamCheckRuntime {
    settings: SpamCheckSettings,
    /// The catalog on disk or in this version, read once.
    catalog: OnceCell<Arc<Catalog>>,
    /// The newest published catalog, once it has been downloaded; it takes precedence.
    latest_catalog: RwLock<Option<Arc<Catalog>>>,
    /// Loaded engines by identifier, each kept while its configuration stays the same.
    loaded: Mutex<HashMap<String, LoadedEngine>>,
    /// One lock per engine for its configuration, and one per version for its package. Whoever needs
    /// both takes the version's first.
    changes: SynchronousMutex<HashMap<(String, Option<String>), ChangeLock>>,
    /// Installations by engine and version: those in progress, and failed ones until the next attempt.
    installations: SynchronousMutex<HashMap<(String, String), SpamEngineInstallation>>,
}

/// A loaded engine and the configuration it was loaded with.
#[derive(Clone)]
struct LoadedEngine {
    configuration: SpamEngineConfiguration,
    engine: Arc<ManagedEngine>,
    /// Counts checks, so a stop scheduled after one is skipped when another followed.
    checks: Arc<AtomicU64>,
}

impl SpamCheckRuntime {
    /**
     * List the installed engines that are turned on. No program is started.
     */
    async fn enabled(
        &self,
        storage: &dyn Storage,
    ) -> Result<Vec<SpamEngineConfiguration>, ApplicationError> {
        let mut configurations = storage.list_spam_engines().await?;
        configurations.retain(|configuration| {
            configuration.enabled
                && configuration.release.as_ref().is_some_and(|release| {
                    let packages = self.settings.packages.join(&configuration.identifier);
                    // Deleted by hand, it is no more installed here than in the administration.
                    packages.join(release).is_dir()
                })
        });
        Ok(configurations)
    }

    /**
     * Name an engine and its version, also when its package cannot be read: its check then tells what
     * is wrong.
     */
    async fn describe(&self, configuration: SpamEngineConfiguration) -> ActiveSpamEngine {
        let descriptor = self.load(&configuration).await.ok();
        let descriptor = descriptor.as_ref().map(ManagedEngine::descriptor);
        ActiveSpamEngine {
            name: descriptor.map_or_else(
                || configuration.identifier.clone(),
                |descriptor| descriptor.name.clone(),
            ),
            version: descriptor
                .map(|descriptor| descriptor.version.clone())
                .unwrap_or_default(),
            identifier: configuration.identifier,
        }
    }

    /**
     * Check a message with one enabled engine and schedule its stop for when nobody uses it.
     * Engines are independent, so several can check at the same time.
     */
    async fn check(
        self: &Arc<Self>,
        storage: &dyn Storage,
        identifier: &str,
        message: &[u8],
    ) -> Result<SpamCheck, ApplicationError> {
        let configuration = self
            .enabled(storage)
            .await?
            .into_iter()
            .find(|configuration| configuration.identifier == identifier)
            .ok_or(ApplicationError::NotFound)?;
        let LoadedEngine { engine, checks, .. } = self.activate(&configuration).await?;
        let check = checks.fetch_add(1, Ordering::Relaxed) + 1;
        let report = engine.check(message).await;
        self.stop_when_idle(identifier.to_owned(), checks, check);
        let descriptor = engine.descriptor();
        Ok(SpamCheck {
            report: report?,
            engine: SpamEngine {
                identifier: configuration.identifier.clone(),
                name: descriptor.name.clone(),
                version: descriptor.version.clone(),
                score: descriptor.score.clone(),
                custom_rules: engine.has_custom_rules().await,
                default_rules: configuration.default_rules || !descriptor.default_rules.optional,
            },
        })
    }

    /**
     * Return the engine of a configuration, replacing one loaded with another configuration.
     */
    async fn activate(
        &self,
        configuration: &SpamEngineConfiguration,
    ) -> Result<LoadedEngine, SpamCheckError> {
        let mut loaded = self.loaded.lock().await;
        if let Some(current) = loaded.get(&configuration.identifier)
            && current.configuration == *configuration
        {
            return Ok(current.clone());
        }
        let engine = LoadedEngine {
            configuration: configuration.clone(),
            engine: Arc::new(self.load(configuration).await?),
            checks: Arc::new(AtomicU64::new(0)),
        };
        let previous = loaded.insert(configuration.identifier.clone(), engine.clone());
        drop(loaded);
        if let Some(previous) = previous {
            previous.engine.stop().await;
        }
        Ok(engine)
    }

    /**
     * Stop one loaded engine, if it is, and forget it. The others keep running.
     */
    async fn deactivate(&self, identifier: &str) {
        let loaded = self.loaded.lock().await.remove(identifier);
        if let Some(loaded) = loaded {
            loaded.engine.stop().await;
        }
    }

    /**
     * Read the installed package of a configuration without starting its program.
     */
    async fn load(
        &self,
        configuration: &SpamEngineConfiguration,
    ) -> Result<ManagedEngine, SpamCheckError> {
        let release = configuration
            .release
            .as_ref()
            .ok_or_else(|| SpamCheckError::InvalidPackage("it is not installed".into()))?;
        // Versions do not share their files: another one may not understand them.
        let version = release
            .rsplit_once('-')
            .map_or(release.as_str(), |(version, _)| version);
        let identifier = &configuration.identifier;
        let mut settings = EngineSettings::new(
            self.settings.packages.join(identifier).join(release),
            self.settings.state.join(identifier).join(version),
        );
        settings.rules_root = self.settings.rules_root.clone();
        settings.default_rules = configuration.default_rules;
        ManagedEngine::load(settings).await
    }

    /**
     * Stop an engine after the idle time, unless it was asked for another check or replaced.
     */
    fn stop_when_idle(self: &Arc<Self>, identifier: String, checks: Arc<AtomicU64>, check: u64) {
        let idle_timeout = self.settings.idle_timeout;
        let runtime = Arc::downgrade(self);
        tokio::spawn(async move {
            tokio::time::sleep(idle_timeout).await;
            let Some(runtime) = runtime.upgrade() else {
                return;
            };
            let mut loaded = runtime.loaded.lock().await;
            let idle = loaded.get(&identifier).is_some_and(|engine| {
                Arc::ptr_eq(&engine.checks, &checks) && checks.load(Ordering::Relaxed) == check
            });
            let engine = idle.then(|| loaded.remove(&identifier)).flatten();
            drop(loaded);
            if let Some(engine) = engine {
                engine.engine.stop().await;
            }
        });
    }
}

impl Application {
    /**
     * Let Owners install spam engines; without settings there are none.
     */
    pub fn with_spam_check_settings(mut self, settings: Option<SpamCheckSettings>) -> Self {
        self.spam_checks = settings.map(|settings| {
            Arc::new(SpamCheckRuntime {
                settings,
                catalog: OnceCell::new(),
                latest_catalog: RwLock::new(None),
                loaded: Mutex::new(HashMap::new()),
                changes: SynchronousMutex::new(HashMap::new()),
                installations: SynchronousMutex::new(HashMap::new()),
            })
        });
        self
    }

    /**
     * Look for the newest published catalog in the background, if the settings allow it.
     *
     * Until it arrives, or when it cannot be used, engines come from the catalog of this version.
     * Only the list of packages is downloaded: installing one stays an Owner's choice.
     */
    pub fn refresh_spam_catalog(&self) {
        let Some(runtime) = &self.spam_checks else {
            return;
        };
        if !runtime.settings.catalog_updates || runtime.settings.catalog.is_some() {
            return;
        }
        // A slow download must not keep a stopped installation and its engines alive.
        let runtime = Arc::downgrade(runtime);
        tokio::spawn(async move {
            match Catalog::latest().await {
                Ok(catalog) => {
                    if let Some(runtime) = runtime.upgrade() {
                        runtime.use_latest_catalog(catalog);
                    }
                }
                Err(error) => {
                    tracing::warn!(%error, "the newest spam engine catalog is not available");
                }
            }
        });
    }
}

impl AuthorizedApplication {
    /**
     * List the engines that would check an authorized message, without checking it.
     */
    pub async fn message_spam_engines(
        &self,
        identifier: MessageIdentifier,
    ) -> Result<Vec<ActiveSpamEngine>, ApplicationError> {
        self.spam_check_source(identifier).await?;
        let mut engines = Vec::new();
        if let Some(runtime) = &self.application.spam_checks {
            for configuration in runtime.enabled(self.application.storage.as_ref()).await? {
                engines.push(runtime.describe(configuration).await);
            }
        }
        engines.sort_by_key(|engine| engine.name.to_lowercase());
        Ok(engines)
    }

    /**
     * Check the captured source of an authorized message with one of the enabled engines.
     *
     * The result is the engine's own, on its own scale. Access is verified before the engine sees
     * the message. Nothing is stored: rules may change at any time, and with them the result.
     */
    pub async fn check_message_spam(
        &self,
        identifier: MessageIdentifier,
        engine: &str,
    ) -> Result<SpamCheck, ApplicationError> {
        let message = self.spam_check_source(identifier).await?;
        let runtime = self
            .application
            .spam_checks
            .as_ref()
            .ok_or(ApplicationError::NotFound)?;
        runtime
            .check(self.application.storage.as_ref(), engine, &message)
            .await
            .inspect_err(|error| {
                // Transports hide the reason, which may name local paths.
                if let ApplicationError::SpamCheck(error) = error {
                    tracing::error!(%error, engine, "spam check failed");
                }
            })
    }

    /**
     * Return the captured source of a message the user may read.
     */
    async fn spam_check_source(
        &self,
        identifier: MessageIdentifier,
    ) -> Result<Vec<u8>, ApplicationError> {
        let message = self
            .application
            .storage
            .get_user_message(self.user_identifier, identifier)
            .await?
            .ok_or(ApplicationError::NotFound)?;
        authorization::require_snapshot(
            &self.application.storage,
            self.user_identifier,
            &message.facts,
        )
        .await?;
        Ok(message.raw_message)
    }
}
