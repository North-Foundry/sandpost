//! Installation and configuration of spam engines by Owners.
use super::{
    AuthorizedApplication, Catalog, InstallError, Mutex, PoisonError, SpamCheckRuntime,
    SpamEngineConfiguration, Storage,
};
use crate::ApplicationError;
use sandpost_spam_check::{
    CatalogEngine, EngineDescriptor, InstallProgress, RulesLevel, compare_versions, install,
    version_series,
};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Arc;

/// Most rule problems reported at once.
const MAXIMUM_PROBLEMS: usize = 50;

/// An engine, from the catalog or installed, and its state in this installation.
#[derive(Debug, Clone, Serialize)]
pub struct SpamEngineDetails {
    #[serde(rename = "id")]
    pub identifier: String,
    pub name: String,
    pub homepage: String,
    pub license: String,
    pub enabled: bool,
    /// The one version that checks messages when the engine is enabled; absent without a package.
    pub version: Option<String>,
    /// Every version that can be downloaded or already is, newest first.
    pub versions: Vec<SpamEngineVersion>,
    /// Whether the engine's own rules count.
    pub default_rules: bool,
    /// Whether they can be left out; unknown, and false, until the engine is installed.
    pub default_rules_optional: bool,
    /// The folders of the user's own rules, from the most general to the most specific. There are
    /// those of every downloaded version, and none when the engine accepts no rules.
    pub rules: Vec<SpamEngineRules>,
}

/// A version of an engine and whether it is on this computer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SpamEngineVersion {
    pub version: String,
    /// The package to download, unless it or a later revision is installed.
    pub available: Option<SpamEnginePackage>,
    pub installed: Option<SpamEnginePackage>,
    /// An installation in progress, or the last one when it failed.
    pub installation: Option<SpamEngineInstallation>,
}

/// The package of a version.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SpamEnginePackage {
    /// Increases when the same version is packaged again.
    pub revision: u32,
    /// Bytes to download; absent for an installed package.
    pub size: Option<u64>,
}

/// A folder with the user's own rules and the files found in it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SpamEngineRules {
    /// `4` for every 4.x, `4.0.3` for that version alone, or nothing for all of them.
    pub version: Option<String>,
    pub directory: PathBuf,
    pub files: Vec<String>,
    /// Whether the chosen version reads it.
    pub used: bool,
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
    /// The downloaded version to use; without one, the current choice stays or the newest is used.
    #[serde(default)]
    pub version: Option<String>,
}

/// A package on disk.
struct InstalledPackage {
    /// Name of its folder, such as `4.0.3-1`.
    release: String,
    descriptor: EngineDescriptor,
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
        // Only a known identifier becomes a path.
        if listed.is_none() && configuration.is_none() {
            return Err(ApplicationError::NotFound);
        }
        let engine = match listed {
            Some(engine) => engine,
            None => (&self
                .packages(identifier)
                .await
                .first()
                .ok_or(ApplicationError::NotFound)?
                .descriptor)
                .into(),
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
     * List the usable packages of an engine on disk, newest first. A package gets its folder only
     * when it is complete.
     */
    async fn packages(&self, identifier: &str) -> Vec<InstalledPackage> {
        let mut packages = Vec::new();
        let directory = self.settings.packages.join(identifier);
        let Ok(mut entries) = tokio::fs::read_dir(directory).await else {
            return packages;
        };
        while let Ok(Some(entry)) = entries.next_entry().await {
            let Ok(descriptor) = EngineDescriptor::load(&entry.path()).await else {
                continue;
            };
            let release = format!("{}-{}", descriptor.version, descriptor.revision);
            if descriptor.identifier == identifier && entry.file_name() == release.as_str() {
                packages.push(InstalledPackage {
                    release,
                    descriptor,
                });
            }
        }
        packages.sort_by(|first, second| {
            let (first, second) = (&first.descriptor, &second.descriptor);
            compare_versions(&second.version, &first.version)
                .then(second.revision.cmp(&first.revision))
        });
        packages
    }

    /**
     * Describe an engine. A package that was deleted by hand counts as not installed.
     */
    async fn details(
        &self,
        engine: &CatalogEngine,
        configuration: SpamEngineConfiguration,
    ) -> SpamEngineDetails {
        let packages = self.packages(&configuration.identifier).await;
        let selected = packages
            .iter()
            .find(|package| Some(&package.release) == configuration.release.as_ref())
            .map(|package| &package.descriptor);
        let mut versions: Vec<&str> = packages
            .iter()
            .map(|package| package.descriptor.version.as_str())
            .chain(
                engine
                    .releases
                    .iter()
                    .map(|release| release.version.as_str()),
            )
            .collect();
        versions.sort_by(|first, second| compare_versions(second, first));
        versions.dedup();
        SpamEngineDetails {
            enabled: configuration.enabled && selected.is_some(),
            version: selected.map(|descriptor| descriptor.version.clone()),
            versions: versions
                .into_iter()
                .map(|version| self.version(engine, version, &packages))
                .collect(),
            default_rules: configuration.default_rules,
            default_rules_optional: selected
                .is_some_and(|descriptor| descriptor.default_rules.optional),
            rules: self.rules(&configuration, &packages).await,
            identifier: configuration.identifier,
            name: engine.name.clone(),
            homepage: engine.homepage.clone(),
            license: engine.license.clone(),
        }
    }

    /**
     * Describe one version: its newest package here, and the one that would replace it.
     */
    fn version(
        &self,
        engine: &CatalogEngine,
        version: &str,
        packages: &[InstalledPackage],
    ) -> SpamEngineVersion {
        let installed = packages
            .iter()
            .map(|package| &package.descriptor)
            .find(|descriptor| descriptor.version == version);
        let offered = engine.only(version);
        SpamEngineVersion {
            version: version.to_owned(),
            available: offered
                .as_ref()
                .and_then(CatalogEngine::installable)
                .filter(|(release, _)| {
                    installed.is_none_or(|installed| {
                        release.is_newer_than(&installed.version, installed.revision)
                    })
                })
                .map(|(release, archive)| SpamEnginePackage {
                    revision: release.revision,
                    size: Some(archive.size),
                }),
            installed: installed.map(|descriptor| SpamEnginePackage {
                revision: descriptor.revision,
                size: None,
            }),
            installation: self.installation(&engine.identifier, version),
        }
    }

    /**
     * List the folders of the user's rules that the downloaded versions read, general ones first.
     */
    async fn rules(
        &self,
        configuration: &SpamEngineConfiguration,
        packages: &[InstalledPackage],
    ) -> Vec<SpamEngineRules> {
        let mut rules: Vec<SpamEngineRules> = Vec::new();
        for package in packages {
            let used = Some(&package.release) == configuration.release.as_ref();
            let configuration = SpamEngineConfiguration {
                release: Some(package.release.clone()),
                ..configuration.clone()
            };
            let Ok(engine) = self.load(&configuration).await else {
                continue;
            };
            for (RulesLevel { version, directory }, files) in engine.custom_rules().await {
                if let Some(known) = rules.iter_mut().find(|rules| rules.version == version) {
                    known.used |= used;
                    continue;
                }
                rules.push(SpamEngineRules {
                    version,
                    directory,
                    files: files
                        .iter()
                        .filter_map(|file| Some(file.file_name()?.to_string_lossy().into_owned()))
                        .collect(),
                    used,
                });
            }
        }
        rules.sort_by(|first, second| {
            let (Some(first), Some(second)) = (&first.version, &second.version) else {
                return first.version.is_some().cmp(&second.version.is_some());
            };
            let (first_series, second_series) = (version_series(first), version_series(second));
            // Newest series first, each before its versions.
            compare_versions(second_series, first_series)
                .then((first != first_series).cmp(&(second != second_series)))
                .then_with(|| compare_versions(second, first))
        });
        rules
    }

    /**
     * Return the lock of an engine's configuration, or of the package of one of its versions, so a
     * long download holds back neither the engine nor its other versions.
     */
    fn change_lock(&self, engine: &str, version: Option<&str>) -> Arc<Mutex<()>> {
        self.changes
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .entry((engine.to_owned(), version.map(str::to_owned)))
            .or_default()
            .clone()
    }

    /**
     * Return the installation of a version that is running or failed.
     */
    fn installation(&self, engine: &str, version: &str) -> Option<SpamEngineInstallation> {
        self.installations
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(&(engine.to_owned(), version.to_owned()))
            .cloned()
    }

    /**
     * Record where an installation is, or that it has finished.
     */
    fn set_installation(
        &self,
        engine: &str,
        version: &str,
        installation: Option<SpamEngineInstallation>,
    ) {
        let key = (engine.to_owned(), version.to_owned());
        let mut installations = self
            .installations
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        match installation {
            Some(installation) => installations.insert(key, installation),
            None => installations.remove(&key),
        };
    }

    /**
     * Forget the failed installations of an engine, unless one is still running.
     */
    fn clear_installations(&self, engine: &str) -> Result<(), ApplicationError> {
        let mut installations = self
            .installations
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let is_running = installations.iter().any(|((name, _), installation)| {
            name == engine && !matches!(installation, SpamEngineInstallation::Failed { .. })
        });
        if is_running {
            return Err(ApplicationError::Conflict);
        }
        installations.retain(|(name, _), _| name != engine);
        Ok(())
    }

    /**
     * Download a version of an engine and prove that it starts.
     *
     * The first version is used at once, and a new revision replaces the one in use. Any other
     * version only becomes available to be chosen.
     */
    async fn install(
        self: &Arc<Self>,
        storage: &dyn Storage,
        identifier: &str,
        version: &str,
    ) -> Result<(), &'static str> {
        let (engine, configuration) = self
            .engine(storage, identifier)
            .await
            .map_err(|_| "write")?;
        let offered = engine.only(version).ok_or("download")?;
        let package = install(&offered, &self.settings.packages, |progress| {
            self.set_installation(
                identifier,
                version,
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
            tracing::error!(%error, engine = %identifier, version, "spam engine installation failed");
            match error {
                InstallError::Download(_) => "download",
                InstallError::Integrity => "integrity",
                InstallError::InvalidPackage(_) => "package",
                InstallError::Write(_) => "write",
            }
        })?;
        self.set_installation(identifier, version, Some(SpamEngineInstallation::Starting));
        let release = package
            .file_name()
            .map(|name| name.to_string_lossy().into_owned());
        let started = async {
            let engine = self
                .load(&SpamEngineConfiguration {
                    release: release.clone(),
                    ..configuration
                })
                .await?;
            if let Err(error) = engine.create_custom_rules().await {
                // The engine works without them, and the folder may be read-only on purpose.
                tracing::warn!(%error, "the folders of the spam rules could not be created");
            }
            let started = engine.prepare().await;
            engine.stop().await;
            started
        };
        if let Err(error) = started.await {
            tracing::error!(%error, engine = %identifier, version, "the installed spam engine does not start");
            remove(&package).await;
            return Err("start");
        }
        let lock = self.change_lock(identifier, None);
        let _change = lock.lock().await;
        // Read again: the Owner may have changed the engine during the download.
        let (_, mut configuration) = self
            .engine(storage, identifier)
            .await
            .map_err(|_| "write")?;
        let current = self.load(&configuration).await.ok();
        if current.is_none_or(|current| current.descriptor().version == version) {
            configuration.enabled |= configuration.release.is_none();
            configuration.release = release;
            if let Err(error) = storage.save_spam_engine(&configuration).await {
                tracing::error!(%error, "the spam engine could not be saved");
                remove(&package).await;
                return Err("write");
            }
            self.deactivate(identifier).await;
        }
        self.remove_version(identifier, version, Some(&package))
            .await;
        Ok(())
    }

    /**
     * Delete the packages of a version, except the one that replaces them.
     */
    async fn remove_version(&self, identifier: &str, version: &str, except: Option<&Path>) {
        for package in self.packages(identifier).await {
            let directory = self.settings.packages.join(identifier);
            let directory = directory.join(&package.release);
            if package.descriptor.version == version && Some(directory.as_path()) != except {
                remove(&directory).await;
            }
        }
    }

    /**
     * Refuse a version whose use would break the user's rules, which the current one accepts.
     */
    async fn require_valid_rules(
        &self,
        configuration: &SpamEngineConfiguration,
    ) -> Result<(), ApplicationError> {
        if self
            .load(configuration)
            .await?
            .validate_rules()
            .await?
            .valid
        {
            return Ok(());
        }
        Err(ApplicationError::InvalidInput(
            "the rules have problems with this version".into(),
        ))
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
     * List the engines of the catalog, then the installed ones it does not have. Nothing is requested
     * from the network.
     */
    pub async fn list_spam_engines(&self) -> Result<Vec<SpamEngineDetails>, ApplicationError> {
        self.require_owner().await?;
        let Some(runtime) = &self.application.spam_checks else {
            return Ok(Vec::new());
        };
        let mut identifiers: Vec<String> = runtime
            .catalog()
            .await?
            .engines
            .iter()
            .map(|engine| engine.identifier.clone())
            .collect();
        for configuration in self.application.storage.list_spam_engines().await? {
            if !identifiers.contains(&configuration.identifier) {
                identifiers.push(configuration.identifier);
            }
        }
        let mut engines = Vec::new();
        for identifier in &identifiers {
            match self.spam_engine_details(runtime, identifier).await {
                Ok(engine) => engines.push(engine),
                // Neither a catalog nor a package describes it any more.
                Err(ApplicationError::NotFound) => {}
                Err(error) => return Err(error),
            }
        }
        Ok(engines)
    }

    /**
     * Start downloading a version of an engine, or its newer revision, in the background.
     *
     * Progress is part of the engine's details. Asking again while it runs, or when the newest
     * package is already installed, changes nothing.
     */
    pub async fn install_spam_engine(
        &self,
        identifier: &str,
        version: &str,
    ) -> Result<SpamEngineDetails, ApplicationError> {
        let runtime = self.spam_engines().await?;
        let details = self.spam_engine_details(runtime, identifier).await?;
        let known = details
            .versions
            .iter()
            .find(|known| known.version == version)
            .ok_or(ApplicationError::NotFound)?;
        let Some(available) = &known.available else {
            if known.installed.is_some() {
                return Ok(details);
            }
            return Err(ApplicationError::InvalidInput(
                "this version has no package for this system".into(),
            ));
        };
        let lock = runtime.change_lock(identifier, Some(version));
        let Ok(change) = lock.try_lock_owned() else {
            return Ok(details);
        };
        let total = available.size.unwrap_or_default();
        runtime.set_installation(
            identifier,
            version,
            Some(SpamEngineInstallation::Downloading { received: 0, total }),
        );
        let task = runtime.clone();
        let storage = self.application.storage.clone();
        let (engine, name) = (identifier.to_owned(), version.to_owned());
        tokio::spawn(async move {
            let result = task.install(storage.as_ref(), &engine, &name).await;
            let failure = result
                .err()
                .map(|reason| SpamEngineInstallation::Failed { reason });
            task.set_installation(&engine, &name, failure);
            drop(change);
        });
        self.spam_engine_details(runtime, identifier).await
    }

    /**
     * Turn an engine on or off, and choose its version and whether its own rules count.
     *
     * Another version is used only if it accepts the user's rules; otherwise nothing changes.
     */
    pub async fn update_spam_engine(
        &self,
        identifier: &str,
        request: SpamEngineRequest,
    ) -> Result<SpamEngineDetails, ApplicationError> {
        let runtime = self.spam_engines().await?;
        let lock = runtime.change_lock(identifier, None);
        let _change = lock.lock().await;
        let storage = self.application.storage.as_ref();
        let (_, previous) = runtime.engine(storage, identifier).await?;
        let packages = runtime.packages(identifier).await;
        let current = packages
            .iter()
            .find(|package| Some(&package.release) == previous.release.as_ref());
        let chosen = match &request.version {
            Some(version) if current.is_none_or(|it| it.descriptor.version != *version) => packages
                .iter()
                .find(|package| package.descriptor.version == *version),
            _ => current.or(packages.first()),
        }
        .ok_or_else(|| {
            ApplicationError::InvalidInput("the version must be downloaded first".into())
        })?;
        if !request.default_rules && !chosen.descriptor.default_rules.optional {
            return Err(ApplicationError::InvalidInput(
                "this engine cannot work without its own rules".into(),
            ));
        }
        let configuration = SpamEngineConfiguration {
            identifier: identifier.to_owned(),
            enabled: request.enabled,
            default_rules: request.default_rules,
            release: Some(chosen.release.clone()),
        };
        if current.is_some_and(|current| current.release != chosen.release) {
            runtime.require_valid_rules(&configuration).await?;
        }
        storage.save_spam_engine(&configuration).await?;
        runtime.deactivate(identifier).await;
        self.spam_engine_details(runtime, identifier).await
    }

    /**
     * Turn an engine off and delete all its versions. The user's rules stay.
     */
    pub async fn remove_spam_engine(
        &self,
        identifier: &str,
    ) -> Result<SpamEngineDetails, ApplicationError> {
        let runtime = self.spam_engines().await?;
        let lock = runtime.change_lock(identifier, None);
        let _change = lock.lock().await;
        let storage = self.application.storage.as_ref();
        let (engine, mut configuration) = runtime.engine(storage, identifier).await?;
        runtime.clear_installations(identifier)?;
        configuration.enabled = false;
        configuration.release = None;
        storage.save_spam_engine(&configuration).await?;
        runtime.deactivate(identifier).await;
        for package in runtime.packages(identifier).await {
            let directory = runtime.settings.packages.join(identifier);
            remove(&directory.join(package.release)).await;
        }
        // Described from before the removal: without its packages, only a catalog knows the engine.
        Ok(runtime.details(&engine, configuration).await)
    }

    /**
     * Delete one version of an engine. If it was in use, the newest one left takes its place, and
     * without any the engine is turned off.
     */
    pub async fn remove_spam_engine_version(
        &self,
        identifier: &str,
        version: &str,
    ) -> Result<SpamEngineDetails, ApplicationError> {
        let runtime = self.spam_engines().await?;
        let _package = runtime
            .change_lock(identifier, Some(version))
            .try_lock_owned()
            .map_err(|_| ApplicationError::Conflict)?;
        let lock = runtime.change_lock(identifier, None);
        let _change = lock.lock().await;
        let storage = self.application.storage.as_ref();
        let (engine, mut configuration) = runtime.engine(storage, identifier).await?;
        let (removed, left): (Vec<_>, Vec<_>) = runtime
            .packages(identifier)
            .await
            .into_iter()
            .partition(|package| package.descriptor.version == version);
        if !left
            .iter()
            .any(|package| Some(&package.release) == configuration.release.as_ref())
        {
            configuration.release = left.first().map(|package| package.release.clone());
            configuration.enabled &= configuration.release.is_some();
            storage.save_spam_engine(&configuration).await?;
        }
        if !removed.is_empty() {
            runtime.deactivate(identifier).await;
            runtime.remove_version(identifier, version, None).await;
        }
        runtime.set_installation(identifier, version, None);
        Ok(runtime.details(&engine, configuration).await)
    }

    /**
     * Ask a downloaded version whether the rules it would use now are valid.
     */
    pub async fn validate_spam_engine_rules(
        &self,
        identifier: &str,
        version: &str,
    ) -> Result<SpamEngineRulesValidation, ApplicationError> {
        let runtime = self.spam_engines().await?;
        let (_, mut configuration) = runtime
            .engine(self.application.storage.as_ref(), identifier)
            .await?;
        let packages = runtime.packages(identifier).await;
        let package = packages
            .into_iter()
            .find(|package| package.descriptor.version == version)
            .ok_or_else(|| {
                ApplicationError::InvalidInput("the version must be downloaded first".into())
            })?;
        configuration.release = Some(package.release);
        let engine = runtime.load(&configuration).await?;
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
