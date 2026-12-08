-- #1299: operator tokens. An operator lets an agent act in the operator area as a named token, with
-- a role no higher than their own (operator, supervisor or administrator), read-only or not.
-- Like `api_tokens`, only a keyed SHA-256 of the token is kept (`token_hash`); the token itself is
-- shown once. Every token expires. A revoked token keeps its row, so a later request with it is
-- still tied to its maker and audited. The row goes with the operator who made it.
CREATE TABLE operator_tokens (
    id UUID PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    created_by INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role INT2 NOT NULL,
    access INT2 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    CONSTRAINT operator_tokens_token_hash_key UNIQUE (token_hash),
    CONSTRAINT operator_tokens_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 60),
    CONSTRAINT operator_tokens_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT operator_tokens_role_check CHECK (role IN (2, 3, 4)),
    CONSTRAINT operator_tokens_access_check CHECK (access IN (1, 2))
);

-- The cascade from a deleted operator, and a password change revoking that operator's tokens.
CREATE INDEX idx_operator_tokens_created_by ON operator_tokens (created_by, created_at DESC);

-- 44 = an operator token was created, 45 = an operator token was revoked, 46 = a request with an
-- operator token was refused. 41 to 43 are billing's gift events. Each row is on the operator who
-- made the token, and `identifier` names the token (`<id> ... role=<role> access=<access>
-- name=<name>`).
ALTER TABLE auth_audits
    DROP CONSTRAINT auth_audits_event_type_check,
    ADD CONSTRAINT auth_audits_event_type_check
        CHECK (event_type = ANY (ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46]))
        NOT VALID;
ALTER TABLE auth_audits VALIDATE CONSTRAINT auth_audits_event_type_check;
