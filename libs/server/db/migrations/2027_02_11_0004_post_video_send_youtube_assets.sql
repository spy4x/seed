-- Track uploaded YouTube captions and thumbnail per send so retries stay idempotent.
ALTER TABLE post_video_sends ADD COLUMN IF NOT EXISTS captions_sent_at TIMESTAMPTZ;
ALTER TABLE post_video_sends ADD COLUMN IF NOT EXISTS thumbnail_sent_at TIMESTAMPTZ;
