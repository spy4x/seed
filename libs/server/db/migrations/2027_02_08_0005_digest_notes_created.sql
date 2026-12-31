-- The weekly digest counts new notes by creation time, independent of later edits.
CREATE INDEX idx_notes_group_created_active
    ON notes (group_id, created_at)
    WHERE deleted_at IS NULL;
