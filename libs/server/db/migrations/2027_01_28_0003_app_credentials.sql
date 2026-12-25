-- #2570: credentials a person makes for an app that asks for a Client ID and a Client secret. `id` is
-- the Client ID. Only the SHA-256 of the secret is kept: the secret is random, and is shown once. An
-- approval names the client in `api_tokens.oauth_client_id`, without a foreign key, since most
-- approved apps have no row here.
CREATE TABLE app_credentials (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(60) NOT NULL,
    redirect_uri VARCHAR(2000) NOT NULL,
    secret_hash CHAR(64) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT app_credentials_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 60),
    CONSTRAINT app_credentials_redirect_uri_check CHECK (redirect_uri ~* '^https:'),
    CONSTRAINT app_credentials_secret_hash_check CHECK (secret_hash ~ '^[0-9a-f]{64}$')
);

CREATE INDEX idx_app_credentials_user_id ON app_credentials (user_id, created_at DESC);

-- 53 and 54: app credentials were created, and deleted (`AuthAuditEventType`).
ALTER TABLE auth_audits
    DROP CONSTRAINT auth_audits_event_type_check,
    ADD CONSTRAINT auth_audits_event_type_check
        CHECK (event_type = ANY (ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54]))
        NOT VALID;
ALTER TABLE auth_audits VALIDATE CONSTRAINT auth_audits_event_type_check;
