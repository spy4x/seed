-- #418: an image an operator uploads from the blog editor. Its id is its `images` row's (#464): the
-- worker makes its widths, and the website serves them at `/blog/images/<id>/<file>`. An image is
-- tied to no post, since a body names it by address. `created_by` names the operator without a
-- foreign key, so the image outlives the operator and the demo's nightly wipe, which keeps the blog
-- and empties `users` (docs/demo.md).
CREATE TABLE IF NOT EXISTS blog_images (
    id UUID PRIMARY KEY REFERENCES images (id) ON DELETE CASCADE,
    created_by INT4 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);
