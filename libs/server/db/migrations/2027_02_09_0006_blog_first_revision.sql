-- Older posts need their current text in history before the first edit replaces it.
-- The author need not be the last editor, so leave both saved_by fields null.
INSERT INTO blog_post_revisions (
    id, post_id, slug, title, seo_title, description, tldr, topic, cover_url, cover_alt, intro,
    related_feature, author_url, body_md, language, translation_of, created_at
)
SELECT uuidv7(), p.id, p.slug, p.title, p.seo_title, p.description, p.tldr, p.topic,
    p.cover_url, p.cover_alt, p.intro, p.related_feature, p.author_url, p.body_md,
    p.language, p.translation_of, p.updated_at
FROM blog_posts AS p
WHERE NOT EXISTS (
    SELECT 1 FROM blog_post_revisions AS r WHERE r.post_id = p.id
);
