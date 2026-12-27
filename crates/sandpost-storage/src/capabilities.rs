//! Storage capabilities grouped by domain.

mod access_tokens;
mod health;
mod link_checks;
mod message_shares;
mod messages;
mod outbound;
mod personas;
mod scopes;
mod search;
mod smtp_server;
mod spam_engines;
mod storage;
mod users;
mod views;

pub use access_tokens::AccessTokenStorage;
pub use health::StorageHealth;
pub use link_checks::LinkCheckStorage;
pub use message_shares::MessageShareStorage;
pub use messages::MessageStorage;
pub use outbound::{OUTBOUND_ATTEMPT_RETENTION, OUTBOUND_DELIVERY_RETENTION, OutboundStorage};
pub use personas::{PERSONA_EXECUTION_RETENTION, PERSONA_PENDING_EXECUTION_LIMIT, PersonaStorage};
pub use scopes::ScopeStorage;
pub use search::SearchSynchronizationStorage;
pub use smtp_server::SmtpServerStorage;
pub use spam_engines::SpamEngineStorage;
pub use storage::Storage;
pub use users::UserStorage;
pub use views::ViewStorage;
