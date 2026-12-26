-- User-owned credentials for programs. Only the digest of the secret is stored, and the password
-- hash verified at creation binds the token to the owner's current password.
CREATE TABLE access_tokens (
    identifier TEXT PRIMARY KEY,
    owner_identifier TEXT NOT NULL REFERENCES users(identifier) ON DELETE CASCADE,
    name TEXT NOT NULL,
    permission TEXT NOT NULL CHECK (permission IN ('read', 'organize')),
    token_hash TEXT NOT NULL UNIQUE,
    verified_password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NULL,
    last_used_at INTEGER NULL
);

CREATE INDEX access_tokens_owner ON access_tokens(owner_identifier, created_at);
