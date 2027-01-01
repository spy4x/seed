-- Lets a sharing channel be a YouTube channel.

ALTER TABLE blog_channels
    DROP CONSTRAINT IF EXISTS blog_channels_kind_check,
    ADD CONSTRAINT blog_channels_kind_check CHECK (kind IN (
        'devto', 'telegram', 'mastodon', 'bluesky', 'hashnode', 'linkedin', 'youtube', 'x',
        'reddit', 'hackernews', 'newsletter', 'other'
    ));
