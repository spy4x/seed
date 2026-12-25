-- #1393: the name an approved app gives itself, which nobody checked. The token lists show it next to
-- the app's verified `name`. NULL for a personal token, for an app that names itself after its own
-- host, and for approvals made before this migration.
ALTER TABLE api_tokens
    ADD COLUMN oauth_client_name VARCHAR(100),
    ADD CONSTRAINT api_tokens_oauth_client_name_check
        CHECK (oauth_client_name IS NULL OR oauth_client_id IS NOT NULL);
