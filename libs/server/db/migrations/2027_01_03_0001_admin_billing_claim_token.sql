-- #1699: a billing action's claim names the request that holds it. A duplicate of an action whose
-- first try is still running is refused, and only the holder of `claim_token` gives the key back,
-- so a duplicate never calls the provider without an audit row to follow. A claim older than the
-- lease (`claimed_at`) is taken over by a retry with a new token. Existing rows keep a `NULL` token:
-- each was audited or its request ended long ago.
ALTER TABLE admin_billing_actions
    ADD COLUMN claim_token UUID,
    ADD COLUMN claimed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL;

UPDATE admin_billing_actions SET claimed_at = created_at;
