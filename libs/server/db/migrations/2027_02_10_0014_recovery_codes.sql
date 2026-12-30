-- The unused recovery codes of an authenticator app, as hashes. An app connected before has none.
ALTER TABLE user_totp ADD COLUMN IF NOT EXISTS recovery_code_hashes TEXT[] DEFAULT '{}' NOT NULL;
