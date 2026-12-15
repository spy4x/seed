-- Profile pictures kept before image processing existed have no `images` row, so they are served
-- as stored, metadata included. Queue each missing picture for the worker's `files.image-process`
-- job so its stripped variants are built and the original is deleted, and mark the person's
-- picture preparing until the job finishes. Running this twice inserts and updates nothing.
WITH queued AS (
    INSERT INTO images (id, object_key)
    SELECT u.picture_id, 'pictures/' || u.picture_id
    FROM users AS u
    WHERE u.picture_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM images AS i WHERE i.id = u.picture_id)
    ON CONFLICT DO NOTHING
    RETURNING id
),
marked AS (
    UPDATE users
    SET picture_state = 1, updated_at = now()
    WHERE picture_id IN (SELECT id FROM queued)
)
INSERT INTO outbox_events (
    id, event_kind, aggregate_type, aggregate_id, aggregate_version, available_at
)
SELECT
    uuidv7(),
    'files.image-process',
    'job',
    queued.id,
    floor(extract(epoch FROM now()) * 1000)::bigint,
    now()
FROM queued
ON CONFLICT (aggregate_type, aggregate_id, aggregate_version, event_kind) DO NOTHING;
