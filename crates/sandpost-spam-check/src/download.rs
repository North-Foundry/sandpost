//! Reception of package archives over HTTPS or from a local file.
use crate::{Archive, InstallError};
use http_body_util::{BodyExt, Empty};
use hyper::body::{Bytes, Incoming};
use hyper::{Request, Response, StatusCode, header};
use hyper_util::rt::TokioIo;
use sha2::{Digest, Sha256};
use std::fmt::{Display, Write};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;
use tokio::fs::File;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::time::timeout;
use tokio_rustls::TlsConnector;
use tokio_rustls::rustls::{ClientConfig, RootCertStore, crypto::aws_lc_rs, pki_types::ServerName};
use url::{Position, Url};

/// Identifies Sandpost to the servers that publish packages.
const USER_AGENT: &str = concat!("Sandpost/", env!("CARGO_PKG_VERSION"));

/// Release files are usually served by another host after one redirect.
const MAXIMUM_REDIRECTS: usize = 5;

/// Longest wait for a connection, a response or the next bytes; the whole download has no limit.
const IDLE_TIMEOUT: Duration = Duration::from_secs(30);

/// Writes received bytes while checking that they are the expected ones.
struct Receiver<'a, P> {
    file: File,
    digest: Sha256,
    received: u64,
    archive: &'a Archive,
    progress: &'a P,
}

impl<P: Fn(u64)> Receiver<'_, P> {
    /**
     * Write some bytes, refusing more than the archive has.
     */
    async fn write(&mut self, bytes: &[u8]) -> Result<(), InstallError> {
        self.received += bytes.len() as u64;
        if self.received > self.archive.size {
            return Err(InstallError::Integrity);
        }
        self.digest.update(bytes);
        self.file.write_all(bytes).await?;
        (self.progress)(self.received);
        Ok(())
    }

    /**
     * Compare size and checksum once everything has arrived.
     */
    async fn finish(mut self) -> Result<(), InstallError> {
        self.file.flush().await?;
        let mut checksum = String::new();
        for byte in self.digest.finalize() {
            let _ = write!(checksum, "{byte:02x}");
        }
        if self.received == self.archive.size && checksum.eq_ignore_ascii_case(&self.archive.sha256)
        {
            Ok(())
        } else {
            Err(InstallError::Integrity)
        }
    }
}

/**
 * Save an archive to `target`, reporting the bytes received, and verify its size and checksum.
 */
pub(crate) async fn download(
    archive: &Archive,
    target: &Path,
    progress: &(impl Fn(u64) + Sync),
) -> Result<(), InstallError> {
    let mut receiver = Receiver {
        file: File::create(target).await?,
        digest: Sha256::new(),
        received: 0,
        archive,
        progress,
    };
    if archive.url.starts_with("https://") {
        let mut body = request(&archive.url).await?.into_body();
        while let Some(frame) = timeout(IDLE_TIMEOUT, body.frame()).await.map_err(failed)? {
            if let Ok(bytes) = frame.map_err(failed)?.into_data() {
                receiver.write(&bytes).await?;
            }
        }
    } else {
        let mut source = File::open(&archive.url).await.map_err(failed)?;
        let mut buffer = vec![0; 64 * 1024];
        while let count @ 1.. = source.read(&mut buffer).await? {
            receiver.write(&buffer[..count]).await?;
        }
    }
    receiver.finish().await
}

/**
 * Receive a small document over HTTPS, refusing one above `limit` bytes.
 */
pub(crate) async fn fetch(address: &str, limit: usize) -> Result<Vec<u8>, InstallError> {
    let mut body = request(address).await?.into_body();
    let mut content = Vec::new();
    while let Some(frame) = timeout(IDLE_TIMEOUT, body.frame()).await.map_err(failed)? {
        if let Ok(bytes) = frame.map_err(failed)?.into_data() {
            if content.len() + bytes.len() > limit {
                return Err(failed("the document is too large"));
            }
            content.extend_from_slice(&bytes);
        }
    }
    Ok(content)
}

/**
 * Describe a failure to receive an archive.
 */
fn failed(error: impl Display) -> InstallError {
    InstallError::Download(error.to_string())
}

/**
 * Request an HTTPS address and follow its redirects, which must use HTTPS as well.
 */
async fn request(address: &str) -> Result<Response<Incoming>, InstallError> {
    let mut url = Url::parse(address).map_err(failed)?;
    let tls = tls_connector().await?;
    for _ in 0..=MAXIMUM_REDIRECTS {
        let response = timeout(IDLE_TIMEOUT, send(&url, &tls))
            .await
            .map_err(failed)??;
        if response.status() == StatusCode::OK {
            return Ok(response);
        }
        let location = response
            .status()
            .is_redirection()
            .then(|| response.headers().get(header::LOCATION)?.to_str().ok())
            .flatten()
            .ok_or_else(|| failed(format!("the server answered {}", response.status())))?;
        url = url.join(location).map_err(failed)?;
    }
    Err(failed("too many redirects"))
}

/**
 * Send one request on a connection of its own.
 */
async fn send(url: &Url, tls: &TlsConnector) -> Result<Response<Incoming>, InstallError> {
    let host = url
        .host_str()
        .filter(|_| url.scheme() == "https")
        .ok_or_else(|| failed("packages must be served over HTTPS"))?;
    let name = ServerName::try_from(host.to_owned()).map_err(failed)?;
    let stream = TcpStream::connect((host, url.port_or_known_default().unwrap_or(443)))
        .await
        .map_err(failed)?;
    let stream = tls.connect(name, stream).await.map_err(failed)?;
    let (mut sender, connection) = hyper::client::conn::http1::handshake(TokioIo::new(stream))
        .await
        .map_err(failed)?;
    // Ends with the response body, because the sender is dropped here.
    tokio::spawn(connection);
    let request = Request::get(&url[Position::BeforePath..Position::AfterQuery])
        .header(
            header::HOST,
            &url[Position::BeforeHost..Position::AfterPort],
        )
        .header(header::USER_AGENT, USER_AGENT)
        .header(header::ACCEPT, "application/octet-stream")
        .body(Empty::<Bytes>::new())
        .map_err(failed)?;
    sender.send_request(request).await.map_err(failed)
}

/**
 * Trust the certificates the system trusts.
 */
async fn tls_connector() -> Result<TlsConnector, InstallError> {
    let roots = tokio::task::spawn_blocking(|| {
        let mut roots = RootCertStore::empty();
        roots.add_parsable_certificates(rustls_native_certs::load_native_certs().certs);
        roots
    })
    .await
    .map_err(failed)?;
    let mut configuration =
        ClientConfig::builder_with_provider(Arc::new(aws_lc_rs::default_provider()))
            .with_safe_default_protocol_versions()
            .map_err(failed)?
            .with_root_certificates(roots)
            .with_no_client_auth();
    configuration.alpn_protocols = vec![b"http/1.1".to_vec()];
    Ok(TlsConnector::from(Arc::new(configuration)))
}
