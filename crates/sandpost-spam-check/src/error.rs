//! Errors of spam checks.
use std::time::Duration;
use thiserror::Error;

/// Why an engine package could not be installed.
#[derive(Debug, Error)]
pub enum InstallError {
    /// The archive could not be received.
    #[error("the package could not be downloaded: {0}")]
    Download(String),
    /// The received bytes are not the ones the catalog describes.
    #[error("the package is not the one the catalog describes")]
    Integrity,
    /// The archive is not a usable engine package.
    #[error("the package is not valid: {0}")]
    InvalidPackage(String),
    /// The package could not be written.
    #[error("the package could not be saved: {0}")]
    Write(#[from] std::io::Error),
}

/// Why a message or a set of rules could not be checked.
#[derive(Debug, Error)]
pub enum SpamCheckError {
    /// The package has no usable descriptor.
    #[error("the engine package is not valid: {0}")]
    InvalidPackage(String),
    /// The package needs a protocol this version of Sandpost does not speak.
    #[error("the engine uses protocol {0}, which this version of Sandpost does not support")]
    UnsupportedProtocol(u32),
    /// The message is above the size an engine accepts.
    #[error("the message is {size} bytes, more than the {limit} bytes that can be checked")]
    MessageTooLarge { size: usize, limit: usize },
    /// The program could not be started.
    #[error("the engine could not be started: {0}")]
    Start(#[source] std::io::Error),
    /// The program ended or closed its output; carries its last diagnostics.
    #[error("the engine stopped unexpectedly: {0}")]
    Stopped(String),
    /// The program did not answer in time and was ended.
    #[error("the engine did not answer within {} seconds", .0.as_secs_f32())]
    Timeout(Duration),
    /// The program answered something outside the protocol and was ended.
    #[error("the engine gave an invalid answer: {0}")]
    InvalidAnswer(String),
    /// The engine reported that it could not check this message; it stays available.
    #[error("the engine could not check the message: {0}")]
    Rejected(String),
}
