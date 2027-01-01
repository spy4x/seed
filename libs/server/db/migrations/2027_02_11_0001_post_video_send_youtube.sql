-- Upload session URL and YouTube video id for resumable video uploads (#1778).
ALTER TABLE post_video_sends ADD COLUMN IF NOT EXISTS upload_url TEXT;
ALTER TABLE post_video_sends ADD COLUMN IF NOT EXISTS external_video_id VARCHAR(100);
