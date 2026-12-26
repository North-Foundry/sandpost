//! Personal access tokens that let a user's programs act through the Model Context Protocol.
use crate::{AccessTokenIdentifier, UserIdentifier};
use serde::{Deserialize, Serialize};

/// A user-owned credential for programs, bounded by its owner's current access.
///
/// The secret exists only as a one-way digest in storage and is deliberately absent from this
/// representation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AccessToken {
    #[serde(rename = "id")]
    pub identifier: AccessTokenIdentifier,
    #[serde(rename = "owner_id")]
    pub owner_identifier: UserIdentifier,
    /// Descriptive label chosen by the owner, such as "Claude Code".
    pub name: String,
    pub permission: AccessTokenPermission,
    /// Unix seconds, UTC.
    pub created_at: i64,
    /// Unix seconds, UTC, from which the token is refused; tokens without one do not expire.
    pub expires_at: Option<i64>,
    /// Unix seconds, UTC, of a recent successful use, if any.
    pub last_used_at: Option<i64>,
}

/// The most a token may do. It narrows its owner's role and never widens it.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Default, Serialize, Deserialize,
)]
#[serde(rename_all = "snake_case")]
pub enum AccessTokenPermission {
    /// Read mail, folders, Views and Personas.
    #[default]
    Read,
    /// Also organize mail, check links and save Views and Personas.
    Organize,
}

impl AccessTokenPermission {
    /// Every permission, from the narrowest to the widest.
    pub const ALL: [Self; 2] = [Self::Read, Self::Organize];

    /**
     * Return the stable lowercase name used in storage and transport representations.
     */
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Read => "read",
            Self::Organize => "organize",
        }
    }

    /**
     * Parse a stable permission name, rejecting unknown values.
     */
    pub fn parse(value: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|permission| permission.as_str() == value)
    }
}
