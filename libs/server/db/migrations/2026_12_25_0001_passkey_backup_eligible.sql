-- Whether a passkey may be backed up (the authenticator's backup-eligible flag). The flag never
-- changes for a real credential, so a sign-in whose flag differs from the stored one is refused as
-- a cloned or swapped authenticator. NULL is unknown and not checked: a passkey added before this
-- column, whose flag nobody kept.
ALTER TABLE auth_passkeys ADD COLUMN IF NOT EXISTS backup_eligible BOOLEAN;

-- A backed-up passkey is backup eligible; one that is not backed up may be either, so it stays NULL.
UPDATE auth_passkeys SET backup_eligible = true WHERE backed_up AND backup_eligible IS NULL;
