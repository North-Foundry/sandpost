//! Versioned HTTP transport for the local development catcher.

mod access_tokens;
mod authentication;
mod embedded;
mod error;
mod events;
mod imap;
mod inboxes;
mod link_checks;
mod logs;
mod mailbox;
mod management;
mod message_shares;
mod messages;
mod outbound;
mod personas;
mod public_origin;
mod read_status;
mod routing;
mod smtp;
mod spam_engines;

pub use authentication::allowed_origin;
pub use embedded::EMBEDDED_FRONTEND;
pub use public_origin::{InvalidPublicOrigin, PublicOrigin};
pub use routing::{router, router_with_embedded_frontend, router_with_frontend};
pub use sandpost_application::{Application as ApplicationState, MessageEvent};

#[cfg(test)]
mod tests;
