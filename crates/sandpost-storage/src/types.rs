//! Backend-independent request and result types used by the storage contract.

/// The backend-independent filter representation accepted by message queries.
///
/// This is the canonical Sandpost query AST produced by the shared query language parser. A
/// backend compiles it into its own execution strategy but never receives raw SQL.
pub type FilterExpression = sandpost_query::Expression;

mod access_tokens;
mod message_shares;
mod messages;
mod outbound;
mod personas;
mod search;
mod smtp;
mod spam_engines;
mod users;

pub use access_tokens::{AccessTokenCredential, NewAccessToken};
pub use message_shares::{MessageShareSummary, NewMessageShare};
pub use messages::{MessageListQuery, MessageSummary};
pub use outbound::{
    NewOutboundDelivery, NewOutboundRecipient, NewRoutingAction, NewSmtpOutbound,
    OutboundAttemptResult, OutboundDeliveryQuery, OutboundDeliveryReader, OutboundRecipientUpdate,
    RoutingActionUpdate, SmtpOutboundCredential, SmtpOutboundPassword, SmtpOutboundSettings,
};
pub use personas::{NewPersona, PersonaExecutionEntry, PersonaUpdate};
pub use search::{IndexedMessage, SearchOperation, SearchSynchronization};
pub use smtp::{NewSmtpAccess, SmtpAccessCredential};
pub use spam_engines::SpamEngineConfiguration;
pub use users::{NewUser, UpdateUser};
