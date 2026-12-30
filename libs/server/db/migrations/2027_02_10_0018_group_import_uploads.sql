-- #2056: a large group import. The file arrives in parts and is kept here until it is imported; the
-- row keeps the preview and result for retries. Nightly cleanup skips active uploads.
CREATE TABLE group_import_uploads (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    byte_size BIGINT NOT NULL,
    preview JSONB,
    result JSONB,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT group_import_uploads_byte_size_check CHECK (byte_size > 0)
);

CREATE INDEX idx_group_import_uploads_user_id ON group_import_uploads (user_id);

CREATE TABLE group_import_upload_parts (
    upload_id UUID NOT NULL REFERENCES group_import_uploads(id) ON DELETE CASCADE,
    part BIGINT NOT NULL,
    data BYTEA NOT NULL,
    PRIMARY KEY (upload_id, part)
);
