-- The SHA-256 of the token that finished a reset, so the same browser can send that step again after
-- a lost answer. Null while the reset waits. A finished row waits for no code and lasts a few
-- minutes.
ALTER TABLE password_reset_requests ADD COLUMN IF NOT EXISTS finished_token_hash TEXT;
