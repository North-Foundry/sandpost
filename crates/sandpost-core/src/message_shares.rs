//! Public links that let anyone holding them read one message.
use crate::{MessageIdentifier, MessageShareIdentifier, UserIdentifier};
use serde::{Deserialize, Serialize};

/// A user's public link to one message, which works while its owner may read the message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MessageShare {
    #[serde(rename = "id")]
    pub identifier: MessageShareIdentifier,
    /// Unguessable last segment of the link; whoever knows it can read the message.
    pub token: String,
    #[serde(rename = "message_id")]
    pub message_identifier: MessageIdentifier,
    #[serde(rename = "owner_id")]
    pub owner_identifier: UserIdentifier,
    /// Unix seconds, UTC.
    pub created_at: i64,
}
