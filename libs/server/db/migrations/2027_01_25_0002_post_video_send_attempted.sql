-- #1134: Telegram has no idempotency key, so the `blog.video-send` job writes `attempted_at` and
-- commits before it calls a channel. A queued row that already has it belongs to a run that stopped
-- before the channel answered: the video may be posted, so the job fails the row for the operator
-- to check instead of sending again. A row from before this column has NULL, which is "not tried".
ALTER TABLE post_video_sends ADD COLUMN IF NOT EXISTS attempted_at TIMESTAMPTZ;
