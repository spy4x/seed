-- #3026: deleting a mailed post keeps its slugs here, so its file, loaded again, is not mailed again.
CREATE TABLE IF NOT EXISTS blog_mailed_slugs (
    slug VARCHAR(100) PRIMARY KEY,
    sent_at TIMESTAMPTZ NOT NULL
);
