-- An upload's row in the ledger now outlives its account, with `user_id` emptied, until the next
-- nightly clean-up. The row is the only record of a file that was moved into place and never got
-- its own row, and dropping it with the account would leave that file in the store for good.
ALTER TABLE file_uploads
    ALTER COLUMN user_id DROP NOT NULL,
    DROP CONSTRAINT file_uploads_user_id_fkey,
    ADD CONSTRAINT file_uploads_user_id_fkey
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
