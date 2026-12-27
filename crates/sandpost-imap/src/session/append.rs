//! APPEND: accept and drop the client's copy of mail that was already captured, refuse the rest.
//!
//! Mailboxes show captured mail only, so nothing is ever stored. Mail clients upload a copy of
//! each message they send; when that message was captured over SMTP the copy is redundant and
//! APPEND succeeds. Any other message is refused, because a client moving mail from another
//! server deletes its original as soon as APPEND succeeds.
use super::{Next, Session, bounded, command_input::CommandRead};
use crate::{
    backend::{Account, BackendError, ImapBackend},
    protocol::response::{ResponseCode, Status},
};
use tokio::io::{AsyncRead, AsyncWrite};

/**
 * Return the header section at the start of a message, or `None` when it does not end there.
 *
 * `complete` states that `start` is the whole message, whose header may then lack a blank line.
 */
fn header_section(start: &[u8], complete: bool) -> Option<&[u8]> {
    let mut line_start = 0;
    while let Some(length) = start[line_start..].iter().position(|byte| *byte == b'\n') {
        let line_end = line_start + length + 1;
        if matches!(&start[line_start..line_end], b"\n" | b"\r\n") {
            return Some(&start[..line_end]);
        }
        line_start = line_end;
    }
    complete.then_some(start)
}

impl<Stream, Backend> Session<Stream, Backend>
where
    Stream: AsyncRead + AsyncWrite + Unpin + Send + 'static,
    Backend: ImapBackend,
{
    /**
     * Answer an APPEND whose message literal of `size` octets was just announced.
     *
     * A synchronizing literal is requested only when the message could be accepted; otherwise the
     * refusal spares the upload. Non-synchronizing literals arrive regardless and are drained.
     */
    pub(super) async fn receive_append(
        &mut self,
        tag: Option<&str>,
        destination: Result<String, String>,
        size: usize,
        synchronizing: bool,
    ) -> std::io::Result<CommandRead> {
        let acceptable = self.check_append(tag, destination, size).await;
        if synchronizing {
            match acceptable {
                Some(Next::Continue) => {}
                Some(Next::Close) => return Ok(CommandRead::Fatal),
                None => return Ok(CommandRead::Refused),
            }
            self.connection
                .output
                .continuation("Ready for literal data");
            self.connection.flush().await?;
        }
        let retained = self.limits().maximum_command_size;
        let start = self.connection.read_literal_start(size, retained).await?;
        self.discard_rest_of_command().await?;
        match acceptable {
            Some(Next::Continue) => {}
            Some(Next::Close) => return Ok(CommandRead::Fatal),
            None => return Ok(CommandRead::Refused),
        }
        let captured = match header_section(&start, start.len() == size) {
            Some(header) => {
                let limit = self.limits().backend_timeout;
                bounded(limit, self.account().has_captured(header))
                    .await
                    .and_then(|result| result)
            }
            None => Ok(false),
        };
        match captured {
            Ok(true) => {
                self.connection.output.status(
                    tag,
                    Status::Ok,
                    None,
                    "APPEND completed; the message was already captured",
                );
            }
            Ok(false) => self.cannot_append(tag),
            Err(BackendError::AccountRevoked) => {
                self.revoked();
                return Ok(CommandRead::Fatal);
            }
            Err(BackendError::Unavailable(_)) => self.append_unavailable(tag),
        }
        Ok(CommandRead::Refused)
    }

    /**
     * Decide whether an APPEND may continue to its message.
     *
     * `Some(Next::Continue)` allows it, `Some(Next::Close)` ends the session, and `None` means a
     * refusal was queued.
     */
    async fn check_append(
        &mut self,
        tag: Option<&str>,
        destination: Result<String, String>,
        size: usize,
    ) -> Option<Next> {
        if self.account.is_none() {
            self.connection.output.status(
                tag,
                Status::Bad,
                None,
                "Command requires authentication",
            );
            return None;
        }
        let name = match destination {
            Ok(name) => name,
            Err(message) => {
                self.connection.output.status(
                    tag,
                    Status::Bad,
                    None,
                    &format!("Invalid command: {message}"),
                );
                return None;
            }
        };
        let names = match self.validate_account().await {
            Ok(()) => self.mailbox_names().await,
            Err(error) => Err(error),
        };
        match names {
            Ok(names) if !names.contains(&name) => {
                self.connection.output.status(
                    tag,
                    Status::No,
                    Some(&ResponseCode::TryCreate),
                    "Mailbox does not exist",
                );
                None
            }
            Ok(_) if size > self.limits().maximum_append_size => {
                self.connection.output.status(
                    tag,
                    Status::No,
                    Some(&ResponseCode::TooBig),
                    "Message too large",
                );
                None
            }
            Ok(_) => Some(Next::Continue),
            Err(BackendError::AccountRevoked) => Some(self.revoked()),
            Err(BackendError::Unavailable(_)) => {
                self.append_unavailable(tag);
                None
            }
        }
    }

    /**
     * Refuse a message that was not captured.
     */
    pub(super) fn cannot_append(&mut self, tag: Option<&str>) {
        self.connection.output.status(
            tag,
            Status::No,
            Some(&ResponseCode::Cannot),
            "Messages cannot be appended: Sandpost mailboxes show captured mail only",
        );
    }

    /**
     * Report a temporary failure while answering APPEND.
     */
    fn append_unavailable(&mut self, tag: Option<&str>) {
        self.connection.output.status(
            tag,
            Status::No,
            Some(&ResponseCode::Unavailable),
            "Temporarily unavailable, try again later",
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /**
     * The header ends at the first blank line; a truncated header is never reported as whole.
     */
    #[test]
    fn header_sections() {
        assert_eq!(
            header_section(b"A: 1\r\n\r\nbody\r\n\r\n", false),
            Some(&b"A: 1\r\n\r\n"[..])
        );
        assert_eq!(header_section(b"A: 1\n\nx", true), Some(&b"A: 1\n\n"[..]));
        assert_eq!(header_section(b"A: 1\r\n", true), Some(&b"A: 1\r\n"[..]));
        assert_eq!(header_section(b"A: 1\r\nB", false), None);
        assert_eq!(header_section(b"", true), Some(&b""[..]));
    }
}
