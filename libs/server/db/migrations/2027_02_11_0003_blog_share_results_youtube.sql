-- YouTube Analytics columns for shared video results (#1784).
ALTER TABLE blog_share_results
    ADD COLUMN IF NOT EXISTS minutes_watched INT4,
    ADD COLUMN IF NOT EXISTS average_view_duration_seconds INT4,
    ADD COLUMN IF NOT EXISTS subscribers_gained INT4,
    ADD COLUMN IF NOT EXISTS traffic_sources JSONB;

ALTER TABLE blog_share_results
    DROP CONSTRAINT IF EXISTS blog_share_results_counts_check,
    ADD CONSTRAINT blog_share_results_counts_check CHECK (
        (views IS NULL OR views >= 0) AND (reactions IS NULL OR reactions >= 0) AND
        (comments IS NULL OR comments >= 0) AND (score IS NULL OR score >= 0) AND
        (minutes_watched IS NULL OR minutes_watched >= 0) AND
        (average_view_duration_seconds IS NULL OR average_view_duration_seconds >= 0) AND
        (subscribers_gained IS NULL OR subscribers_gained >= 0)
    ),
    DROP CONSTRAINT IF EXISTS blog_share_results_traffic_sources_check,
    ADD CONSTRAINT blog_share_results_traffic_sources_check CHECK (
        traffic_sources IS NULL OR jsonb_typeof(traffic_sources) = 'array'
    ),
    DROP CONSTRAINT IF EXISTS blog_share_results_any_check,
    ADD CONSTRAINT blog_share_results_any_check CHECK (
        num_nonnulls(
            views, reactions, comments, score,
            minutes_watched, average_view_duration_seconds, subscribers_gained
        ) >= 1
    );
