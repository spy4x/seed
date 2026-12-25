-- Comments under blog posts (spy4x/seed#625). A signed-in person writes one; it waits (`pending`)
-- until an operator approves it, and only `approved` comments are ever answered publicly.
-- `removed` is a refusal or a take-down; the row stays, so the audit log still names it.
--
-- - `id` is a UUID version 7 made by the API.
-- - A comment goes with its post and with its author's account (`ON DELETE CASCADE`).
-- - `moderated_by` is the operator who last approved or removed it. It names no foreign key: the
--   audit row keeps who did what, and a deleted operator account must not delete a comment.
-- - The public demo's nightly wipe empties this table with the rest (it references users), while
--   the posts stay (docs/demo.md).
CREATE TABLE blog_comments (
    id UUID PRIMARY KEY,
    post_id UUID NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    status VARCHAR(16) DEFAULT 'pending' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    moderated_at TIMESTAMPTZ,
    moderated_by INT4,
    CONSTRAINT blog_comments_body_check CHECK (length(btrim(body)) >= 1 AND length(body) <= 2000),
    CONSTRAINT blog_comments_status_check CHECK (status IN ('pending', 'approved', 'removed'))
);

-- The post's approved comments, oldest first.
CREATE INDEX idx_blog_comments_post_status_created ON blog_comments (post_id, status, created_at);
-- The operator's queue: one status, oldest or newest first.
CREATE INDEX idx_blog_comments_status_created ON blog_comments (status, created_at);
