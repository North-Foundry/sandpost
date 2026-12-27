//! Composite storage dependency.
use crate::{
    AccessTokenStorage, ImapStorage, LinkCheckStorage, MessageShareStorage, MessageStorage,
    OutboundStorage, PersonaStorage, ScopeStorage, SearchSynchronizationStorage, SmtpServerStorage,
    SpamEngineStorage, StorageHealth, UserStorage, ViewStorage,
};

/// The complete storage dependency used by application and transport layers.
///
/// A concrete backend implements the capability traits above; consumers depend only on Storage
/// (typically through an Arc). Every capability is object-safe, so one trait object serves the
/// whole application.
pub trait Storage:
    UserStorage
    + AccessTokenStorage
    + SmtpServerStorage
    + ImapStorage
    + ScopeStorage
    + ViewStorage
    + MessageStorage
    + MessageShareStorage
    + LinkCheckStorage
    + PersonaStorage
    + OutboundStorage
    + SpamEngineStorage
    + SearchSynchronizationStorage
    + StorageHealth
{
}

impl<T> Storage for T where
    T: UserStorage
        + AccessTokenStorage
        + SmtpServerStorage
        + ImapStorage
        + ScopeStorage
        + ViewStorage
        + MessageStorage
        + MessageShareStorage
        + LinkCheckStorage
        + PersonaStorage
        + OutboundStorage
        + SpamEngineStorage
        + SearchSynchronizationStorage
        + StorageHealth
{
}
