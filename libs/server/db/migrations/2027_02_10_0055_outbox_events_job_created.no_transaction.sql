CREATE INDEX CONCURRENTLY idx_outbox_events_job_created ON outbox_events (created_at DESC, id DESC) WHERE aggregate_type = 'job';
