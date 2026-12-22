-- #1194: an operator approves a post's video before any channel sends it.
--
-- `post_videos.publish_at` is when an approved video goes out; the approval sets it from the
-- request, else from the post. `post_video_sends` holds one row per channel and cut: status 1
-- queued, 2 sent, 3 withdrawn, 4 failed. A withdraw or a new cut marks the queued rows withdrawn,
-- and the send job sends nothing for a row that is not queued. The rows reference only
-- `post_videos` and `blog_channels`, so the demo's nightly wipe keeps them (KEPT_TABLES).
ALTER TABLE post_videos ADD COLUMN publish_at TIMESTAMPTZ;

CREATE TABLE post_video_sends (
    id UUID PRIMARY KEY,
    video_id UUID NOT NULL REFERENCES post_videos(id) ON DELETE CASCADE,
    channel_id UUID NOT NULL REFERENCES blog_channels(id) ON DELETE CASCADE,
    cut_version INT4 NOT NULL,
    status INT2 DEFAULT 1 NOT NULL,
    url VARCHAR(2000),
    error VARCHAR(500),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT post_video_sends_video_channel_cut_key UNIQUE (video_id, channel_id, cut_version),
    CONSTRAINT post_video_sends_cut_version_check CHECK (cut_version >= 1),
    CONSTRAINT post_video_sends_status_check CHECK (status IN (1, 2, 3, 4))
);

-- The cascade from a deleted channel.
CREATE INDEX idx_post_video_sends_channel ON post_video_sends (channel_id);
