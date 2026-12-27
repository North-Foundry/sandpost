//! Tool failures as messages a program can act on, without internal details.
use sandpost_application::{ApplicationError, InstanceError};

/// A failure reported to the caller as a tool error.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct ToolError(pub(crate) String);

impl ToolError {
    /**
     * Build an error from a message for the caller.
     */
    pub(crate) fn new(message: impl Into<String>) -> Self {
        Self(message.into())
    }
}

impl From<ApplicationError> for ToolError {
    /**
     * Keep messages about the caller's input and hide the details of internal failures.
     */
    fn from(error: ApplicationError) -> Self {
        match error {
            ApplicationError::InvalidInput(message) | ApplicationError::InUse(message) => {
                Self(message)
            }
            ApplicationError::InvalidPage => Self::new("limit must be between 1 and 100"),
            ApplicationError::NotFound => {
                Self::new("item not found, or not visible to the owner of this access token")
            }
            ApplicationError::Forbidden => {
                Self::new("the owner of this access token is not allowed to do this")
            }
            ApplicationError::Conflict => {
                Self::new("this conflicts with something that already exists")
            }
            error @ (ApplicationError::Unavailable(_)
            | ApplicationError::Storage(_)
            | ApplicationError::Search(_)
            | ApplicationError::SpamCheck(_)
            | ApplicationError::Io(_)
            | ApplicationError::Instance(_)
            | ApplicationError::Worker(_)) => {
                tracing::error!(%error, "MCP operation failed");
                Self::new("Sandpost could not complete the operation; try again")
            }
        }
    }
}

impl From<InstanceError> for ToolError {
    /**
     * Tell a refused token apart from an instance failure.
     */
    fn from(error: InstanceError) -> Self {
        match error {
            InstanceError::Authentication => Self::new("the access token is no longer valid"),
            error => ApplicationError::Instance(error).into(),
        }
    }
}
