CREATE INDEX CONCURRENTLY idx_outbox_events_closed_unsuccessful ON outbox_events (processed_at) WHERE processed_at IS NOT NULL AND (last_error_code IS NOT NULL OR cancelled_at IS NOT NULL);
