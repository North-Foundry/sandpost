//! Installation and configuration of spam engines by Owners.
use super::{
    AuthorizedApplication, Catalog, InstallError, PoisonError, SpamCheckRuntime,
    SpamEngineConfiguration, Storage,
};
use crate::ApplicationError;
use sandpost_spam_check::{CatalogEngine, InstallProgress, install};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Arc;

/// Most rule problems reported at once.
const MAXIMUM_PROBLEMS: usize = 50;

/// An engine of the catalog, or an installed one, and its state in this installation.
#[derive(Debug, Clone, Serialize)]
pub struct SpamEngineDetails {
    #[serde(rename = "id")]
    pub identifier: String,
    pub name: String,
    pub homepage: String,
    pub license: String,
    /// The package to download: the newest for this system, unless it or a later one is installed.
    pub available: Option<SpamEnginePackage>,
    /// The version in use, or none.
    pub installed: Option<SpamEnginePackage>,
    pub enabled: bool,
    /// Whether the engine's own rules count.
    pub default_rules: bool,
    /// Whether they can be left out; unknown, and false, until the engine is installed.
    pub default_rules_optional: bool,
    /// The user's own rules; absent until the engine is installed or when it accepts none.
    pub rules: Option<SpamEngineRules>,
    /// An installation in progress, or the last one when it failed.
    pub installation: Option<SpamEngineInstallation>,
}

/// A packaged version of an engine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SpamEnginePackage {
    pub version: String,
    /// Increases when the same version is packaged again.
    pub revision: u32,
    /// Bytes to download; absent for an installed package.
    pub size: Option<u64>,
}

/// The folder with the user's own rules and the files found in it.
#[derive(Debug, Clone, Serialize)]
pub struct SpamEngineRules {
    pub directory: PathBuf,
    pub files: Vec<String>,
}

/// Where an installation is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "stage", rename_all = "snake_case")]
pub enum SpamEngineInstallation {
    Downloading {
        received: u64,
        total: u64,
    },
    Extracting,
    Starting,
    /// `reason` is `download`, `integrity`, `package`, `write` or `start`.
    Failed {
        reason: &'static str,
    },
}

/// What an Owner can change about an installed engine.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SpamEngineRequest {
    pub enabled: bool,
    pub default_rules: bool,
}

/// Whether the rules an engine would use are valid.
#[derive(Debug, Clone, Serialize)]
pub struct SpamEngineRulesValidation {
    pub valid: bool,
    pub problems: Vec<String>,
}

impl SpamCheckRuntime {
    /**
     * Return the newest catalog known: the downloaded one, or else the one on disk or built in.
     */
    async fn catalog(&self) -> Result<Arc<Catalog>, ApplicationError> {
        let latest = self
            .latest_catalog
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .clone();
        if let Some(catalog) = latest {
            return Ok(catalog);
        }
        self.catalog
            .get_or_try_init(|| async {
                match &self.settings.catalog {
                    Some(path) => Catalog::load(path).await,
                    None => Catalog::built_in(),
                }
                .map(Arc::new)
            })
            .await
            .cloned()
            .map_err(|error| ApplicationError::Io(std::io::Error::other(error)))
    }

    /**
     * Offer the packages of a newer catalog. Installed engines do not depend on it.
     */
    pub(super) fn use_latest_catalog(&self, catalog: Catalog) {
        *self
            .latest_catalog
            .write()
            .unwrap_or_else(PoisonError::into_inner) = Some(Arc::new(catalog));
    }

    /**
     * Find an engine and its configuration, or the one of an engine never installed.
     *
     * An installed engine that the catalog no longer lists is described by its own package.
     */
    async fn engine(
        &self,
        storage: &dyn Storage,
        identifier: &str,
    ) -> Result<(CatalogEngine, SpamEngineConfiguration), ApplicationError> {
        let listed = self.catalog().await?.engine(identifier).cloned();
        let configuration = storage
            .list_spam_engines()
            .await?
            .into_iter()
            .find(|configuration| configuration.identifier == identifier);
        let engine = match (listed, &configuration) {
            (Some(engine), _) => engine,
            (None, Some(configuration)) if configuration.release.is_some() => {
                match self.load(configuration).await {
                    Ok(installed) => installed.descriptor().into(),
                    // Still listed, so an Owner can see that its package is gone.
                    Err(_) => CatalogEngine {
                        identifier: identifier.to_owned(),
                        name: identifier.to_owned(),
                        homepage: String::new(),
                        license: String::new(),
                        releases: Vec::new(),
                    },
                }
            }
            _ => return Err(ApplicationError::NotFound),
        };
        let configuration = configuration.unwrap_or_else(|| SpamEngineConfiguration {
            identifier: identifier.to_owned(),
            enabled: false,
            default_rules: true,
            release: None,
        });
        Ok((engine, configuration))
    }

    /**
     * Describe an engine. A package that was deleted by hand counts as not installed.
     */
    async fn details(
        &self,
        engine: &CatalogEngine,
        configuration: SpamEngineConfiguration,
    ) -> SpamEngineDetails {
        let installed = self.load(&configuration).await.ok();
        let descriptor = installed.as_ref().map(|engine| engine.descriptor());
        let rules = match &installed {
            Some(installed) => installed.custom_rules().await,
            None => None,
        };
        SpamEngineDetails {
            identifier: engine.identifier.clone(),
            name: engine.name.clone(),
            homepage: engine.homepage.clone(),
            license: engine.license.clone(),
            available: engine
                .installable()
                .filter(|(release, _)| {
                    descriptor.is_none_or(|installed| {
                        release.is_newer_than(&installed.version, installed.revision)
                    })
                })
                .map(|(release, archive)| SpamEnginePackage {
                    version: release.version.clone(),
                    revision: release.revision,
                    size: Some(archive.size),
                }),
            installed: descriptor.map(|descriptor| SpamEnginePackage {
                version: descriptor.version.clone(),
                revision: descriptor.revision,
                size: None,
            }),
            enabled: configuration.enabled && installed.is_some(),
            default_rules: configuration.default_rules,
            default_rules_optional: descriptor
                .is_some_and(|descriptor| descriptor.default_rules.optional),
            rules: rules.map(|(directory, files)| SpamEngineRules {
                directory,
                files: files
                    .iter()
                    .filter_map(|file| Some(file.file_name()?.to_string_lossy().into_owned()))
                    .collect(),
            }),
            installation: self.installation(&engine.identifier),
        }
    }

    /**
     * Return the installation of an engine that is running or failed.
     */
    fn installation(&self, identifier: &str) -> Option<SpamEngineInstallation> {
        self.installations
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(identifier)
            .cloned()
    }

    /**
     * Record where an installation is, or that it has finished.
     */
    fn set_installation(&self, identifier: &str, installation: Option<SpamEngineInstallation>) {
        let mut installations = self
            .installations
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        match installation {
            Some(installation) => installations.insert(identifier.to_owned(), installation),
            None => installations.remove(identifier),
        };
    }

    /**
     * Download an engine, prove that it starts, and only then use it instead of the previous one.
     */
    async fn install(
        self: &Arc<Self>,
        storage: &dyn Storage,
        engine: &CatalogEngine,
        mut configuration: SpamEngineConfiguration,
    ) -> Result<(), &'static str> {
        let identifier = &engine.identifier;
        let package = install(engine, &self.settings.packages, |progress| {
            self.set_installation(
                identifier,
                Some(match progress {
                    InstallProgress::Downloading { received, total } => {
                        SpamEngineInstallation::Downloading { received, total }
                    }
                    InstallProgress::Extracting => SpamEngineInstallation::Extracting,
                }),
            );
        })
        .await
        .map_err(|error| {
            tracing::error!(%error, engine = %identifier, "spam engine installation failed");
            match error {
                InstallError::Download(_) => "download",
                InstallError::Integrity => "integrity",
                InstallError::InvalidPackage(_) => "package",
                InstallError::Write(_) => "write",
            }
        })?;
        self.set_installation(identifier, Some(SpamEngineInstallation::Starting));
        // A first installation turns the engine on; an update respects the Owner's choice.
        configuration.enabled |= configuration.release.is_none();
        configuration.release = package
            .file_name()
            .map(|name| name.to_string_lossy().into_owned());
        let started = async {
            let engine = self.load(&configuration).await?;
            if let Err(error) = engine.create_custom_rules().await {
                // The engine works without them, and the folder may be read-only on purpose.
                tracing::warn!(%error, "the folder of the spam rules could not be created");
            }
            let started = engine.prepare().await;
            engine.stop().await;
            started
        };
        if let Err(error) = started.await {
            tracing::error!(%error, engine = %identifier, "the installed spam engine does not start");
            remove(&package).await;
            return Err("start");
        }
        if let Err(error) = storage.save_spam_engine(&configuration).await {
            tracing::error!(%error, "the spam engine could not be saved");
            remove(&package).await;
            return Err("write");
        }
        self.deactivate(identifier).await;
        self.remove_other_releases(&package).await;
        Ok(())
    }

    /**
     * Delete the releases that a newly installed one replaces.
     */
    async fn remove_other_releases(&self, package: &Path) {
        let Some(directory) = package.parent() else {
            return;
        };
        let Ok(mut entries) = tokio::fs::read_dir(directory).await else {
            return;
        };
        while let Ok(Some(entry)) = entries.next_entry().await {
            if entry.path() != package {
                remove(&entry.path()).await;
            }
        }
    }
}

/**
 * Delete a package folder; a failure only leaves unused files behind.
 */
async fn remove(directory: &Path) {
    if let Err(error) = tokio::fs::remove_dir_all(directory).await
        && error.kind() != std::io::ErrorKind::NotFound
    {
        tracing::warn!(%error, directory = %directory.display(), "a spam engine package could not be removed");
    }
}

impl AuthorizedApplication {
    /**
     * Return the engines' runtime to an Owner.
     */
    async fn spam_engines(&self) -> Result<&Arc<SpamCheckRuntime>, ApplicationError> {
        self.require_owner().await?;
        self.application
            .spam_checks
            .as_ref()
            .ok_or(ApplicationError::NotFound)
    }

    /**
     * Describe one engine as it is now.
     */
    async fn spam_engine_details(
        &self,
        runtime: &SpamCheckRuntime,
        identifier: &str,
    ) -> Result<SpamEngineDetails, ApplicationError> {
        let storage = self.application.storage.as_ref();
        let (engine, configuration) = runtime.engine(storage, identifier).await?;
        Ok(runtime.details(&engine, configuration).await)
    }

    /**
     * List the engines of the catalog, then the installed ones it does not have. Nothing is
     * requested from the network.
     */
    pub async fn list_spam_engines(&self) -> Result<Vec<SpamEngineDetails>, ApplicationError> {
        self.require_owner().await?;
        let Some(runtime) = &self.application.spam_checks else {
            return Ok(Vec::new());
        };
        let catalog = runtime.catalog().await?;
        let mut identifiers: Vec<String> = catalog
            .engines
            .iter()
            .map(|engine| engine.identifier.clone())
            .collect();
        for configuration in self.application.storage.list_spam_engines().await? {
            if configuration.release.is_some() && !identifiers.contains(&configuration.identifier) {
                identifiers.push(configuration.identifier);
            }
        }
        let mut engines = Vec::new();
        for identifier in &identifiers {
            engines.push(self.spam_engine_details(runtime, identifier).await?);
        }
        Ok(engines)
    }

    /**
     * Start installing the newest package of an engine, or updating to it, in the background.
     *
     * Progress is part of the engine's details. Asking again while it runs, or when the newest
     * package is already installed, changes nothing.
     */
    pub async fn install_spam_engine(
        &self,
        identifier: &str,
    ) -> Result<SpamEngineDetails, ApplicationError> {
        let runtime = self.spam_engines().await?;
        let details = self.spam_engine_details(runtime, identifier).await?;
        let Some(available) = &details.available else {
            if details.installed.is_some() {
                return Ok(details);
            }
            return Err(ApplicationError::InvalidInput(
                "this engine has no package for this system".into(),
            ));
        };
        let Ok(change) = runtime.changes.clone().try_lock_owned() else {
            return Ok(details);
        };
        let total = available.size.unwrap_or_default();
        runtime.set_installation(
            identifier,
            Some(SpamEngineInstallation::Downloading { received: 0, total }),
        );
        let runtime = runtime.clone();
        let storage = self.application.storage.clone();
        let name = identifier.to_owned();
        tokio::spawn(async move {
            let result = match runtime.engine(storage.as_ref(), &name).await {
                Ok((engine, configuration)) => {
                    runtime
                        .install(storage.as_ref(), &engine, configuration)
                        .await
                }
                Err(_) => Err("write"),
            };
            let failure = result
                .err()
                .map(|reason| SpamEngineInstallation::Failed { reason });
            runtime.set_installation(&name, failure);
            drop(change);
        });
        self.spam_engine_details(&self.spam_engines().await?.clone(), identifier)
            .await
    }

    /**
     * Turn an installed engine on or off and choose whether its own rules count.
     */
    pub async fn update_spam_engine(
        &self,
        identifier: &str,
        request: SpamEngineRequest,
    ) -> Result<SpamEngineDetails, ApplicationError> {
        let runtime = self.spam_engines().await?;
        let _change = runtime
            .changes
            .try_lock()
            .map_err(|_| ApplicationError::Conflict)?;
        let storage = self.application.storage.as_ref();
        let (_, mut configuration) = runtime.engine(storage, identifier).await?;
        let engine = runtime.load(&configuration).await.map_err(|_| {
            ApplicationError::InvalidInput("the engine must be installed first".into())
        })?;
        if !request.default_rules && !engine.descriptor().default_rules.optional {
            return Err(ApplicationError::InvalidInput(
                "this engine cannot work without its own rules".into(),
            ));
        }
        configuration.enabled = request.enabled;
        configuration.default_rules = request.default_rules;
        storage.save_spam_engine(&configuration).await?;
        runtime.deactivate(identifier).await;
        self.spam_engine_details(runtime, identifier).await
    }

    /**
     * Turn an engine off and delete its package. The user's rules stay.
     */
    pub async fn remove_spam_engine(
        &self,
        identifier: &str,
    ) -> Result<SpamEngineDetails, ApplicationError> {
        let runtime = self.spam_engines().await?;
        let _change = runtime
            .changes
            .try_lock()
            .map_err(|_| ApplicationError::Conflict)?;
        let storage = self.application.storage.as_ref();
        let (engine, mut configuration) = runtime.engine(storage, identifier).await?;
        configuration.enabled = false;
        configuration.release = None;
        storage.save_spam_engine(&configuration).await?;
        runtime.deactivate(identifier).await;
        runtime.set_installation(identifier, None);
        remove(&runtime.settings.packages.join(identifier)).await;
        // Described from before the removal: without its package, only a catalog knows the engine.
        Ok(runtime.details(&engine, configuration).await)
    }

    /**
     * Ask an installed engine whether the rules it would use now are valid.
     */
    pub async fn validate_spam_engine_rules(
        &self,
        identifier: &str,
    ) -> Result<SpamEngineRulesValidation, ApplicationError> {
        let runtime = self.spam_engines().await?;
        let (_, configuration) = runtime
            .engine(self.application.storage.as_ref(), identifier)
            .await?;
        let engine = runtime.load(&configuration).await.map_err(|_| {
            ApplicationError::InvalidInput("the engine must be installed first".into())
        })?;
        let mut validation = engine.validate_rules().await.inspect_err(|error| {
            tracing::error!(%error, "the spam rules could not be validated");
        })?;
        validation.problems.truncate(MAXIMUM_PROBLEMS);
        Ok(SpamEngineRulesValidation {
            valid: validation.valid,
            problems: validation.problems,
        })
    }
}
