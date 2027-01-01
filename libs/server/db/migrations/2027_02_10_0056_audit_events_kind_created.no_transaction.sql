CREATE INDEX CONCURRENTLY idx_audit_events_kind_created ON audit_events (event_kind, created_at DESC, id DESC);
