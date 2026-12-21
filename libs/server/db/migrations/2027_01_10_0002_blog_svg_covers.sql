-- #1838: Seed's own posts draw their covers as SVG code, so `cover_file` names a `.svg` file in
-- `libs/server/blog/seed-posts/covers/` as well as a `.webp` one. The name stays a slug with one of
-- the two endings, so it can never leave that folder, and it still needs `cover_alt`.
--
-- Only the check changes: no row is rewritten, and a second run drops and adds the same check.
ALTER TABLE blog_posts
    DROP CONSTRAINT IF EXISTS blog_posts_cover_file_check,
    ADD CONSTRAINT blog_posts_cover_file_check
        CHECK (cover_file IS NULL OR
            (cover_file ~ '^[a-z0-9]+(-[a-z0-9]+)*\.(svg|webp)$' AND cover_alt IS NOT NULL));
