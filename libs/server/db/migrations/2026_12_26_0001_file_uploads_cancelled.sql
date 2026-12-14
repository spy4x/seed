-- When the uploader cancelled a signed upload, even after `confirm` claimed it (`settled_at`) to
-- copy and check its bytes. `add` checks this under a lock before writing the attachment or its
-- activity log entry, so a file cancelled during "Checking" logs neither "attached" nor "removed".
ALTER TABLE file_uploads ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ(3);
