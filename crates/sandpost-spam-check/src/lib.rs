//! Spam evaluation of messages by interchangeable external engines.
//!
//! An engine is a self-contained package from `sandpost-spam-engine`: a descriptor, `engine.json`,
//! and a program that speaks protocol version 1 over standard input and output. [`ManagedEngine`]
//! starts the program when a message is first checked, keeps it for the next ones, and replaces it
//! after a failure. Every engine answers with the same [`SpamReport`]. What its number means is
//! declared by the descriptor: this crate neither converts nor compares scores.
//!
//! A [`Catalog`] lists the packages that can be downloaded, and [`install`] accepts only the exact
//! bytes it describes.

mod catalog;
mod descriptor;
mod download;
mod error;
mod install;
mod process;
mod report;
mod rules;

pub use catalog::{Archive, Catalog, CatalogEngine, Release, compare_versions};
pub use descriptor::{
    CustomRules, DefaultRules, EngineDescriptor, ScoreDescriptor, ScoreKind, SpamDirection,
};
pub use error::{InstallError, SpamCheckError};
pub use install::{InstallProgress, install};
pub use process::{EngineSettings, ManagedEngine};
pub use report::{EngineVerdict, Finding, RulesValidation, SpamReport, SpamScore};
pub use rules::{RulesLevel, version_series};

/// Version of the engine protocol spoken by this crate.
pub const PROTOCOL_VERSION: u32 = 1;

/// Largest message an engine accepts, in bytes.
pub const MAXIMUM_MESSAGE_SIZE: usize = 64 * 1024 * 1024;
