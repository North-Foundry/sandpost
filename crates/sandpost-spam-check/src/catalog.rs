//! The list of engine packages that can be downloaded.
use crate::download::fetch;
use crate::{EngineDescriptor, InstallError, PROTOCOL_VERSION};
use serde::Deserialize;
use std::cmp::Ordering;
use std::path::Path;
use url::Url;

/// The catalog of this version of Sandpost, copied from `sandpost-spam-engine`.
const BUILT_IN_CATALOG: &str = include_str!("../catalog.json");

/// Always the catalog of the newest release of `sandpost-spam-engine`.
const LATEST_CATALOG_ADDRESS: &str =
    "https://github.com/North-Foundry/sandpost-spam-engine/releases/latest/download/catalog.json";

/// Where every archive named by the newest catalog must be.
const PUBLISHED_ARCHIVES_ADDRESS: &str =
    "https://github.com/North-Foundry/sandpost-spam-engine/releases/download/";

/// Largest catalog accepted from the network, in bytes.
const MAXIMUM_CATALOG_SIZE: usize = 1024 * 1024;

/// Version of the catalog file read by this crate.
const CATALOG_FORMAT: u32 = 1;

/// Engines that can be installed.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
pub struct Catalog {
    pub format: u32,
    pub engines: Vec<CatalogEngine>,
}

/// One engine and its packages.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct CatalogEngine {
    #[serde(rename = "id")]
    pub identifier: String,
    pub name: String,
    pub homepage: String,
    pub license: String,
    /// Newest first.
    pub releases: Vec<Release>,
}

/// One packaged version of an engine.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Release {
    pub version: String,
    pub revision: u32,
    pub protocol: u32,
    pub archives: Vec<Archive>,
}

/// The package of a release for one system.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Archive {
    pub platform: String,
    /// HTTPS address or, in a catalog the operator supplied, a path relative to it.
    pub url: String,
    pub sha256: String,
    pub size: u64,
}

impl Catalog {
    /**
     * Read the catalog compiled into this version, whose archives can only be HTTPS addresses.
     */
    pub fn built_in() -> Result<Self, InstallError> {
        Self::parse(BUILT_IN_CATALOG.as_bytes(), None)
    }

    /**
     * Download the newest published catalog, whose archives can only be published beside it.
     */
    pub async fn latest() -> Result<Self, InstallError> {
        Self::parse_published(&fetch(LATEST_CATALOG_ADDRESS, MAXIMUM_CATALOG_SIZE).await?)
    }

    /**
     * Parse a downloaded catalog, refusing archives from anywhere but the engines' own releases.
     */
    fn parse_published(content: &[u8]) -> Result<Self, InstallError> {
        let catalog = Self::parse(content, None)?;
        let mut archives = catalog
            .engines
            .iter()
            .flat_map(|engine| &engine.releases)
            .flat_map(|release| &release.archives);
        // The parsed address has no `..` left that could lead to another repository.
        if archives.all(|archive| {
            Url::parse(&archive.url)
                .is_ok_and(|url| url.as_str().starts_with(PUBLISHED_ARCHIVES_ADDRESS))
        }) {
            Ok(catalog)
        } else {
            Err(InstallError::InvalidPackage(
                "catalog: an archive is not published with the engines".into(),
            ))
        }
    }

    /**
     * Read a catalog the operator supplied; it may name archives beside it.
     */
    pub async fn load(path: &Path) -> Result<Self, InstallError> {
        let content = tokio::fs::read(path).await?;
        Self::parse(&content, path.parent())
    }

    /**
     * Parse a catalog and check everything that later becomes part of a path.
     */
    fn parse(content: &[u8], directory: Option<&Path>) -> Result<Self, InstallError> {
        let invalid = |reason: String| InstallError::InvalidPackage(format!("catalog: {reason}"));
        let mut catalog: Self =
            serde_json::from_slice(content).map_err(|error| invalid(error.to_string()))?;
        if catalog.format != CATALOG_FORMAT {
            return Err(invalid(format!("unsupported format {}", catalog.format)));
        }
        for engine in &mut catalog.engines {
            if !is_plain_name(&engine.identifier) {
                return Err(invalid("invalid engine identifier".into()));
            }
            // It becomes a link in the interface.
            if !engine.homepage.starts_with("https://") {
                return Err(invalid("homepages must use HTTPS".into()));
            }
            for release in &mut engine.releases {
                if !is_plain_name(&release.version) {
                    return Err(invalid("invalid engine version".into()));
                }
                for archive in &mut release.archives {
                    if archive.url.starts_with("https://") {
                        continue;
                    }
                    let Some(directory) = directory.filter(|_| !archive.url.contains("://")) else {
                        return Err(invalid("archives must use HTTPS".into()));
                    };
                    archive.url = directory.join(&archive.url).to_string_lossy().into_owned();
                }
            }
        }
        Ok(catalog)
    }

    /**
     * Find an engine by its identifier.
     */
    pub fn engine(&self, identifier: &str) -> Option<&CatalogEngine> {
        self.engines
            .iter()
            .find(|engine| engine.identifier == identifier)
    }
}

impl CatalogEngine {
    /**
     * Describe only one version of the engine, or nothing when the catalog does not have it.
     */
    pub fn only(&self, version: &str) -> Option<Self> {
        let releases: Vec<_> = self
            .releases
            .iter()
            .filter(|release| release.version == version)
            .cloned()
            .collect();
        (!releases.is_empty()).then(|| Self {
            releases,
            ..self.clone()
        })
    }

    /**
     * Return the newest release this version of Sandpost can run on this system.
     */
    pub fn installable(&self) -> Option<(&Release, &Archive)> {
        let platform = platform();
        self.releases
            .iter()
            .filter(|release| release.protocol == PROTOCOL_VERSION)
            .find_map(|release| {
                let archive = release
                    .archives
                    .iter()
                    .find(|archive| archive.platform == platform)?;
                Some((release, archive))
            })
    }
}

impl From<&EngineDescriptor> for CatalogEngine {
    /**
     * Describe an installed engine that no catalog lists: it has nothing to download.
     */
    fn from(descriptor: &EngineDescriptor) -> Self {
        Self {
            identifier: descriptor.identifier.clone(),
            name: descriptor.name.clone(),
            homepage: descriptor.homepage.clone(),
            license: descriptor.license.clone(),
            releases: Vec::new(),
        }
    }
}

impl Release {
    /**
     * Whether this release came out after another version and revision of the same engine.
     */
    pub fn is_newer_than(&self, version: &str, revision: u32) -> bool {
        compare_versions(&self.version, version).then(self.revision.cmp(&revision))
            == Ordering::Greater
    }

    /**
     * Name the release as its folder is named, such as `4.0.3-1`.
     */
    pub fn name(&self) -> String {
        format!("{}-{}", self.version, self.revision)
    }
}

/**
 * Name the system this program was built for as packages do.
 */
fn platform() -> String {
    let architecture = match std::env::consts::ARCH {
        "aarch64" => "arm64",
        other => other,
    };
    format!("{}-{architecture}", std::env::consts::OS)
}

/**
 * Order two versions part by part, numbers by value: `4.0.10` follows `4.0.9`.
 */
pub fn compare_versions(first: &str, second: &str) -> Ordering {
    let parts = |version: &str| -> Vec<(Option<u64>, String)> {
        version
            .split(['.', '-', '_'])
            .map(|part| (part.parse().ok(), part.to_owned()))
            .collect()
    };
    let (first, second) = (parts(first), parts(second));
    first
        .iter()
        .zip(&second)
        .map(|(first, second)| match (first.0, second.0) {
            (Some(first), Some(second)) => first.cmp(&second),
            _ => first.1.cmp(&second.1),
        })
        .find(|order| order.is_ne())
        .unwrap_or_else(|| first.len().cmp(&second.len()))
}

/**
 * Whether a value can be the name of a folder on every system.
 */
pub(crate) fn is_plain_name(value: &str) -> bool {
    value.starts_with(|first: char| first.is_ascii_alphanumeric())
        && value.len() <= 64
        && value
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || ".-_".contains(character))
        && !value.ends_with('.')
}

#[cfg(test)]
mod tests {
    use super::*;

    /**
     * Describe one release with the supplied values.
     */
    fn catalog(identifier: &str, protocol: u32, url: &str) -> String {
        serde_json::json!({
            "format": 1,
            "engines": [{
                "id": identifier, "name": "Fake", "homepage": "https://example.test", "license": "MIT",
                "releases": [{
                    "version": "1.0", "revision": 2, "protocol": protocol,
                    "archives": [{ "platform": platform(), "url": url, "sha256": "00", "size": 1 }],
                }],
            }],
        })
        .to_string()
    }

    /**
     * The shipped catalog is readable and lists SpamAssassin.
     */
    #[test]
    fn built_in_catalog_is_valid() {
        let catalog = Catalog::built_in().unwrap();
        assert_eq!(catalog.engine("spamassassin").unwrap().name, "SpamAssassin");
    }

    /**
     * Names that would leave their folder and addresses without TLS are refused.
     */
    #[test]
    fn refuses_unsafe_names_and_addresses() {
        let https = "https://example.test/a";
        assert!(Catalog::parse(catalog("fake", 1, https).as_bytes(), None).is_ok());
        for identifier in ["../fake", "", ".fake", "a/b", "fake."] {
            assert!(Catalog::parse(catalog(identifier, 1, https).as_bytes(), None).is_err());
        }
        for url in ["http://example.test/a", "file:///a", "a.tar.zst"] {
            assert!(Catalog::parse(catalog("fake", 1, url).as_bytes(), None).is_err());
        }
    }

    /**
     * A downloaded catalog names only archives published with the engines, and safe homepages.
     */
    #[test]
    fn published_catalog_stays_in_its_repository() {
        let published = |url: &str| Catalog::parse_published(catalog("fake", 1, url).as_bytes());
        let archive = format!("{PUBLISHED_ARCHIVES_ADDRESS}v1.0.0/a.tar.zst");
        assert!(published(&archive).is_ok());
        assert!(Catalog::parse_published(BUILT_IN_CATALOG.as_bytes()).is_ok());
        for url in [
            "https://example.test/a.tar.zst".to_owned(),
            format!("{PUBLISHED_ARCHIVES_ADDRESS}../../../other/releases/download/v1/a"),
            format!("{PUBLISHED_ARCHIVES_ADDRESS}%2e%2e/%2e%2e/%2e%2e/other/a"),
        ] {
            assert!(published(&url).is_err(), "{url}");
        }
        let script = catalog("fake", 1, &archive).replace("https://example.test", "javascript:x");
        assert!(Catalog::parse_published(script.as_bytes()).is_err());
    }

    /**
     * Versions are ordered by the value of their numbers, then by revision.
     */
    #[test]
    fn orders_releases() {
        let release = |version: &str, revision| Release {
            version: version.into(),
            revision,
            protocol: 1,
            archives: Vec::new(),
        };
        assert!(release("4.0.10", 1).is_newer_than("4.0.9", 7));
        assert!(release("4.0.3", 2).is_newer_than("4.0.3", 1));
        assert!(release("4.1", 1).is_newer_than("4", 1));
        assert!(!release("4.0.3", 2).is_newer_than("4.0.3", 2));
        assert!(!release("4.0.3", 9).is_newer_than("4.0.4", 1));
    }

    /**
     * Reads the catalog really published on GitHub.
     */
    #[tokio::test]
    #[ignore = "needs the network"]
    async fn downloads_the_latest_catalog() {
        let catalog = Catalog::latest().await.unwrap();
        assert!(catalog.engine("spamassassin").is_some());
    }

    /**
     * Only a catalog on disk names files, and releases for a newer Sandpost are not offered.
     */
    #[test]
    fn resolves_local_archives_and_skips_unknown_protocols() {
        let directory = Path::new("folder");
        let parsed =
            Catalog::parse(catalog("fake", 1, "a.zst").as_bytes(), Some(directory)).unwrap();
        let (release, archive) = parsed.engines[0].installable().unwrap();
        assert_eq!(release.name(), "1.0-2");
        assert_eq!(Path::new(&archive.url), directory.join("a.zst"));
        let newer =
            Catalog::parse(catalog("fake", 9, "a.zst").as_bytes(), Some(directory)).unwrap();
        assert!(newer.engines[0].installable().is_none());
    }
}
