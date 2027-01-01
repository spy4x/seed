CREATE INDEX CONCURRENTLY idx_outbox_events_job_kind ON outbox_events (event_kind) WHERE aggregate_type = 'job';
