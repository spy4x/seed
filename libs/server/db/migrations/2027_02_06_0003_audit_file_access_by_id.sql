-- Two files on one note can share a name. Older rows lack fileId, so their NULL keys never collide.
DROP INDEX IF EXISTS idx_audit_events_file_access_once;
CREATE UNIQUE INDEX idx_audit_events_file_access_once
    ON audit_events (event_kind, actor_user_id, group_id, entity_id, (details->>'fileId'), request_id)
    WHERE event_kind IN ('operator.file_opened', 'operator.file_downloaded')
        AND request_id IS NOT NULL;
