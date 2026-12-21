-- #1809: `video:cut` makes three thumbnail candidates, each with a text variant, and `video:send`
-- stores them with the long cut, so the operator can pick one (#2288): a JSON object of the
-- candidate's name (`thumb-1`, `thumb-1-text`, …) to its object key. Only the long video has
-- them; a new cut clears them in the statement that clears the review, and the trigger below
-- queues every file a deleted row or a replaced candidate leaves behind.
--
-- Safe on a table with rows: a nullable column without a default changes the catalogue only.
ALTER TABLE post_videos ADD COLUMN IF NOT EXISTS thumbnail_candidates JSONB;
ALTER TABLE post_videos DROP CONSTRAINT IF EXISTS post_videos_thumbnail_candidates_check;
ALTER TABLE post_videos
  ADD CONSTRAINT post_videos_thumbnail_candidates_check
  CHECK (thumbnail_candidates IS NULL OR kind = 1);

CREATE OR REPLACE FUNCTION queue_post_video_deletion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        INSERT INTO file_deletions (object_key)
        SELECT key FROM unnest(ARRAY[OLD.file_key, OLD.captions_key, OLD.thumbnail_key]) AS key
        WHERE key IS NOT NULL
        UNION
        SELECT value FROM jsonb_each_text(OLD.thumbnail_candidates)
        ON CONFLICT DO NOTHING;
        RETURN OLD;
    END IF;
    INSERT INTO file_deletions (object_key)
    SELECT old_key FROM unnest(
        ARRAY[OLD.file_key, OLD.captions_key, OLD.thumbnail_key],
        ARRAY[NEW.file_key, NEW.captions_key, NEW.thumbnail_key]
    ) AS keys (old_key, new_key)
    WHERE old_key IS NOT NULL AND old_key IS DISTINCT FROM new_key
    UNION
    SELECT before.value FROM jsonb_each_text(OLD.thumbnail_candidates) AS before
    WHERE before.value NOT IN (SELECT value FROM jsonb_each_text(NEW.thumbnail_candidates))
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS post_videos_queue_deletion ON post_videos;
CREATE TRIGGER post_videos_queue_deletion
    AFTER DELETE OR UPDATE OF file_key, captions_key, thumbnail_key, thumbnail_candidates
    ON post_videos
    FOR EACH ROW EXECUTE FUNCTION queue_post_video_deletion();
