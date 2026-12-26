-- Public links to messages, at most one per user and message. The token stays readable so its owner
-- can copy the link again. A share retains its physical message until it is revoked.
CREATE TABLE message_shares (
    identifier TEXT PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    message_identifier TEXT NOT NULL REFERENCES mail(identifier) ON DELETE CASCADE,
    owner_identifier TEXT NOT NULL REFERENCES users(identifier) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    UNIQUE (message_identifier, owner_identifier)
);

CREATE INDEX message_shares_owner ON message_shares(owner_identifier, created_at);
