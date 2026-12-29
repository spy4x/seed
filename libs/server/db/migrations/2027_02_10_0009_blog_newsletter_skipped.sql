-- #2262: older posts cannot distinguish a skipped newsletter from a deliberate opt-out.
ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS newsletter_skipped BOOLEAN DEFAULT FALSE NOT NULL;
