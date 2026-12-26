//! Model Context Protocol endpoint: lets a user's programs verify and organize captured mail.
//!
//! The endpoint is served without protocol sessions, so every request carries an access token and
//! is authorized afresh against current storage. Tools call the same authorized application
//! operations as the browser and the desktop app; nothing here reads storage or widens access.

mod error;
mod server;
mod tools;
mod transport;
mod waits;

pub use transport::{disabled_router, router};

#[cfg(test)]
mod tests;
