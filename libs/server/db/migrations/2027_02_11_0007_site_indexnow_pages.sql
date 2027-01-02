-- #1379: each website address the hourly `site.indexnow` job knows, with its sitemap `lastmod`, so
-- the next run tells IndexNow only about pages that are new or changed (docs/apps.md#indexnow).
CREATE TABLE site_indexnow_pages (
    url TEXT PRIMARY KEY,
    lastmod TEXT NOT NULL
);
