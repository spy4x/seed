-- An `api_tokens` row can also be a person's approval of an OAuth client, such as an AI assistant's
-- app. It names the client in `oauth_client_id` and holds no hash: the client's own tokens are in
-- `mcp_oauth`, and each names this row as its subject. An approval always expires. Code from before
-- this migration looks a token up by its hash, so it never accepts an approval.
ALTER TABLE api_tokens
    ALTER COLUMN token_hash DROP NOT NULL,
    ADD COLUMN oauth_client_id TEXT,
    ADD CONSTRAINT api_tokens_oauth_client_id_check
        CHECK (length(oauth_client_id) BETWEEN 1 AND 2048),
    ADD CONSTRAINT api_tokens_credential_check
        CHECK (num_nonnulls(token_hash, oauth_client_id) = 1),
    ADD CONSTRAINT api_tokens_oauth_expiry_check
        CHECK (oauth_client_id IS NULL OR expires_at IS NOT NULL);
