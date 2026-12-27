//! Installation of engine packages.
use crate::download::download;
use crate::{CatalogEngine, EngineDescriptor, InstallError};
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use tar::EntryType;

/// Most bytes a package may occupy, so a damaged archive cannot fill the disk.
const MAXIMUM_PACKAGE_SIZE: u64 = 1024 * 1024 * 1024;

/// Start of the name of a folder with an installation in progress, inside the engine's one.
const PARTIAL_PREFIX: &str = ".partial-";

/// What an installation is doing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InstallProgress {
    Downloading { received: u64, total: u64 },
    Extracting,
}

/**
 * Install the newest release of an engine for this system in its folder below `directory`, and
 * return the package.
 *
 * The package gets its final name only when it is complete, so an interruption never leaves half
 * of one. Installations of the same release must not overlap, and a running engine of the same
 * release must be stopped first.
 */
pub async fn install(
    engine: &CatalogEngine,
    directory: &Path,
    progress: impl Fn(InstallProgress) + Sync,
) -> Result<PathBuf, InstallError> {
    let (release, archive) = engine
        .installable()
        .ok_or_else(|| InstallError::Download("no package for this system".into()))?;
    let directory = directory.join(&engine.identifier);
    let partial = directory.join(format!("{PARTIAL_PREFIX}{}", release.name()));
    remove_directory(&partial).await?;
    tokio::fs::create_dir_all(&partial).await?;
    let result = async {
        let file = partial.join("archive.tar.zst");
        let total = archive.size;
        progress(InstallProgress::Downloading { received: 0, total });
        download(archive, &file, &|received| {
            progress(InstallProgress::Downloading { received, total });
        })
        .await?;
        progress(InstallProgress::Extracting);
        let package = partial.join("package");
        let extracted = package.clone();
        tokio::task::spawn_blocking(move || extract(&file, &extracted))
            .await
            .map_err(|error| InstallError::InvalidPackage(error.to_string()))??;
        let descriptor = EngineDescriptor::load(&package)
            .await
            .map_err(|error| InstallError::InvalidPackage(error.to_string()))?;
        if (
            &descriptor.identifier,
            &descriptor.version,
            descriptor.revision,
        ) != (&engine.identifier, &release.version, release.revision)
        {
            return Err(InstallError::InvalidPackage(
                "it contains another engine or version".into(),
            ));
        }
        let destination = directory.join(release.name());
        remove_directory(&destination).await?;
        tokio::fs::rename(&package, &destination).await?;
        Ok(destination)
    }
    .await;
    if let Err(error) = remove_directory(&partial).await {
        tracing::warn!(%error, "an incomplete spam engine package could not be removed");
    }
    result
}

/**
 * Remove a folder that may not exist.
 */
async fn remove_directory(directory: &Path) -> std::io::Result<()> {
    match tokio::fs::remove_dir_all(directory).await {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

/**
 * Extract a compressed tar that holds only files and folders, all below `target`.
 */
fn extract(archive: &Path, target: &Path) -> Result<(), InstallError> {
    std::fs::create_dir_all(target)?;
    let content = zstd::Decoder::new(File::open(archive)?)?.take(MAXIMUM_PACKAGE_SIZE);
    let mut archive = tar::Archive::new(content);
    for entry in archive.entries()? {
        let mut entry = entry?;
        let is_plain = matches!(
            entry.header().entry_type(),
            EntryType::Regular | EntryType::Directory
        );
        if !is_plain || !entry.unpack_in(target)? {
            return Err(InstallError::InvalidPackage(
                "it has links or files outside its folder".into(),
            ));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Archive, Release};
    use sha2::{Digest, Sha256};
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicUsize, Ordering};

    /// Distinguishes the folders of tests running at the same time.
    static NEXT_FOLDER: AtomicUsize = AtomicUsize::new(0);

    const DESCRIPTOR: &str = r#"{"id":"fake","name":"Fake","version":"1.0","revision":2,"protocol":1,
        "score":{"kind":"points"},"command":["engine"]}"#;

    /**
     * Create an empty temporary folder.
     */
    fn folder() -> PathBuf {
        let path = std::env::temp_dir().join(format!(
            "sandpost-spam-install-{}-{}",
            std::process::id(),
            NEXT_FOLDER.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&path).unwrap();
        path
    }

    /**
     * Compress a tar with one entry of the given name, type and content, and describe it.
     */
    fn engine(folder: &Path, name: &str, kind: EntryType, content: &str) -> CatalogEngine {
        let mut header = tar::Header::new_ustar();
        // Written directly because the safe setter refuses the paths under test.
        header.as_mut_bytes()[..name.len()].copy_from_slice(name.as_bytes());
        header.set_entry_type(kind);
        header.set_mode(0o644);
        header.set_size(content.len() as u64);
        header.set_cksum();
        let mut builder = tar::Builder::new(Vec::new());
        builder.append(&header, content.as_bytes()).unwrap();
        let bytes = zstd::encode_all(&*builder.into_inner().unwrap(), 1).unwrap();
        let path = folder.join("source.tar.zst");
        std::fs::write(&path, &bytes).unwrap();
        let sha256 = Sha256::digest(&bytes)
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        let architecture = match std::env::consts::ARCH {
            "aarch64" => "arm64",
            other => other,
        };
        CatalogEngine {
            identifier: "fake".into(),
            name: "Fake".into(),
            homepage: String::new(),
            license: String::new(),
            releases: vec![Release {
                version: "1.0".into(),
                revision: 2,
                protocol: 1,
                archives: vec![Archive {
                    platform: format!("{}-{architecture}", std::env::consts::OS),
                    url: path.to_string_lossy().into_owned(),
                    sha256,
                    size: bytes.len() as u64,
                }],
            }],
        }
    }

    /**
     * A described archive is installed under its release, replacing a previous copy, with progress.
     */
    #[tokio::test]
    async fn installs_a_verified_package() {
        let folder = folder();
        let engine = engine(&folder, "engine.json", EntryType::Regular, DESCRIPTOR);
        let steps = Mutex::new(Vec::new());
        for _ in 0..2 {
            let package = install(&engine, &folder, |step| steps.lock().unwrap().push(step))
                .await
                .unwrap();
            assert_eq!(package, folder.join("fake").join("1.0-2"));
            assert!(package.join("engine.json").is_file());
        }
        let total = engine.releases[0].archives[0].size;
        let steps = steps.into_inner().unwrap();
        assert!(steps.contains(&InstallProgress::Downloading {
            received: total,
            total
        }));
        assert!(steps.contains(&InstallProgress::Extracting));
        assert_eq!(std::fs::read_dir(folder.join("fake")).unwrap().count(), 1);
        std::fs::remove_dir_all(folder).unwrap();
    }

    /**
     * Altered, longer, unsafe and foreign archives leave nothing installed.
     */
    #[tokio::test]
    async fn refuses_unexpected_archives() {
        let folder = folder();
        let valid = engine(&folder, "engine.json", EntryType::Regular, DESCRIPTOR);
        let mut altered = valid.clone();
        altered.releases[0].archives[0].sha256 = "0".repeat(64);
        let mut longer = valid.clone();
        longer.releases[0].archives[0].size -= 1;
        for engine in [altered, longer] {
            let error = install(&engine, &folder, |_| {}).await.unwrap_err();
            assert!(matches!(error, InstallError::Integrity), "{error}");
        }
        let foreign = DESCRIPTOR.replace("1.0", "2.0");
        for (name, kind, content) in [
            ("../outside", EntryType::Regular, "x"),
            ("link", EntryType::Symlink, ""),
            ("engine.json", EntryType::Regular, foreign.as_str()),
        ] {
            let engine = engine(&folder, name, kind, content);
            let error = install(&engine, &folder, |_| {}).await.unwrap_err();
            assert!(matches!(error, InstallError::InvalidPackage(_)), "{error}");
        }
        assert_eq!(std::fs::read_dir(folder.join("fake")).unwrap().count(), 0);
        std::fs::remove_dir_all(folder).unwrap();
    }

    /**
     * Downloads a file published on GitHub, which redirects to another host.
     */
    #[tokio::test]
    #[ignore = "needs the network and SANDPOST_TEST_DOWNLOAD_{URL,SHA256,SIZE}"]
    async fn downloads_a_published_file() {
        let value = |name: &str| std::env::var(format!("SANDPOST_TEST_DOWNLOAD_{name}")).unwrap();
        let archive = Archive {
            platform: String::new(),
            url: value("URL"),
            sha256: value("SHA256"),
            size: value("SIZE").parse().unwrap(),
        };
        let folder = folder();
        download(&archive, &folder.join("file"), &|_| {})
            .await
            .unwrap();
        std::fs::remove_dir_all(folder).unwrap();
    }
}
