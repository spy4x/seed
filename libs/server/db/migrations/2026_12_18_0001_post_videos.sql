-- #1130: a blog post's video and Short, uploaded as drafts by a script with an upload token.
--
-- `post_videos` holds at most one video (`kind` 1) and one Short (`kind` 2) per post. `status` is
-- 1 draft, 2 approved, 3 published; an approval belongs to one cut (`cut_version`), so a new cut
-- is a draft again with its approval cleared. The approver is named by id and name without a
-- foreign key to `users`, and the row references only `blog_posts`, so the demo's nightly wipe
-- keeps it with the website's posts (KEPT_TABLES). Title, description, chapters, captions and
-- thumbnail are filled by later steps.
CREATE TABLE post_videos (
    id UUID PRIMARY KEY,
    post_id UUID NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
    kind INT2 NOT NULL,
    file_key VARCHAR(200) NOT NULL,
    content_type VARCHAR(20) NOT NULL,
    size INT8 NOT NULL,
    status INT2 DEFAULT 1 NOT NULL,
    title VARCHAR(100),
    description VARCHAR(5000),
    chapters JSONB,
    captions_key VARCHAR(200),
    thumbnail_key VARCHAR(200),
    approved_at TIMESTAMPTZ,
    approved_by_id INT4,
    approved_by_name VARCHAR(101),
    cut_version INT4 DEFAULT 1 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT post_videos_post_kind_key UNIQUE (post_id, kind),
    CONSTRAINT post_videos_kind_check CHECK (kind IN (1, 2)),
    CONSTRAINT post_videos_status_check CHECK (status IN (1, 2, 3)),
    CONSTRAINT post_videos_content_type_check CHECK (content_type IN ('video/mp4', 'video/webm')),
    CONSTRAINT post_videos_size_check CHECK (size > 0),
    CONSTRAINT post_videos_cut_version_check CHECK (cut_version >= 1),
    -- A draft has no approval; an approved or published cut has one.
    CONSTRAINT post_videos_approval_check CHECK ((status = 1) = (approved_at IS NULL))
);

-- A deleted row's objects, and an object a new cut replaced, are queued for the worker's clean-up
-- in the same transaction (`file_deletions`), so no stored video outlives its row.
CREATE FUNCTION queue_post_video_deletion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        INSERT INTO file_deletions (object_key)
        SELECT key FROM unnest(ARRAY[OLD.file_key, OLD.captions_key, OLD.thumbnail_key]) AS key
        WHERE key IS NOT NULL
        ON CONFLICT DO NOTHING;
        RETURN OLD;
    END IF;
    INSERT INTO file_deletions (object_key)
    SELECT old_key FROM unnest(
        ARRAY[OLD.file_key, OLD.captions_key, OLD.thumbnail_key],
        ARRAY[NEW.file_key, NEW.captions_key, NEW.thumbnail_key]
    ) AS keys (old_key, new_key)
    WHERE old_key IS NOT NULL AND old_key IS DISTINCT FROM new_key
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END;
$$;

CREATE TRIGGER post_videos_queue_deletion
    AFTER DELETE OR UPDATE OF file_key, captions_key, thumbnail_key ON post_videos
    FOR EACH ROW EXECUTE FUNCTION queue_post_video_deletion();

-- The multipart upload in progress for a post's video or Short, at most one per post and kind: a
-- new start replaces it and aborts the old one in the store. Its own table, so `post_videos` holds
-- only finished cuts. The server made `object_key`; `size`, `content_type` and `part_size` are
-- what the start declared and chose, and the finished object is checked against them. `token_id`
-- names the upload token that started it, without a foreign key, so the demo's wipe, which
-- empties `blog_upload_tokens`, keeps this table with the posts (KEPT_TABLES).
CREATE TABLE post_video_uploads (
    post_id UUID NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
    kind INT2 NOT NULL,
    upload_id VARCHAR(1024) NOT NULL,
    object_key VARCHAR(200) NOT NULL,
    content_type VARCHAR(20) NOT NULL,
    size INT8 NOT NULL,
    part_size INT4 NOT NULL,
    token_id UUID NOT NULL,
    started_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    PRIMARY KEY (post_id, kind),
    CONSTRAINT post_video_uploads_kind_check CHECK (kind IN (1, 2)),
    CONSTRAINT post_video_uploads_content_type_check
        CHECK (content_type IN ('video/mp4', 'video/webm')),
    CONSTRAINT post_video_uploads_size_check CHECK (size > 0),
    CONSTRAINT post_video_uploads_part_size_check CHECK (part_size >= 5242880)
);

-- Upload tokens: an operator lets a script upload a post's video and Short, and nothing else.
-- Like `api_tokens`, only a keyed SHA-256 of the token is kept (`token_hash`); the token itself is
-- shown once. Every token expires. A revoked token keeps its row, so a later request with it is
-- still tied to its maker and audited. The row goes with the operator who made it.
CREATE TABLE blog_upload_tokens (
    id UUID PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    created_by INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    CONSTRAINT blog_upload_tokens_token_hash_key UNIQUE (token_hash),
    CONSTRAINT blog_upload_tokens_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 60),
    CONSTRAINT blog_upload_tokens_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$')
);

-- The cascade from a deleted operator, and a password change revoking that operator's tokens.
CREATE INDEX idx_blog_upload_tokens_created_by ON blog_upload_tokens (created_by, created_at DESC);

-- 37 = an upload token was created, 38 = an upload token finished an upload, 39 = an upload token
-- was revoked, 40 = a request with a revoked or expired upload token was refused. Each row is on
-- the operator who made the token, and `identifier` names the token (`<id> ... name=<name>`).
ALTER TABLE auth_audits
    DROP CONSTRAINT auth_audits_event_type_check,
    ADD CONSTRAINT auth_audits_event_type_check
        CHECK (event_type = ANY (ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40]))
        NOT VALID;
ALTER TABLE auth_audits VALIDATE CONSTRAINT auth_audits_event_type_check;
