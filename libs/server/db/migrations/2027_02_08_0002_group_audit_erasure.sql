-- Group file reads and removals can quote content even when an operator acted.
-- Keep the operator marker and administrative facts such as the role changed.
CREATE OR REPLACE FUNCTION erased_group_details(kind TEXT, facts JSONB) RETURNS JSONB
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN facts ? 'operator' OR kind IN ('operator.file_opened', 'operator.file_downloaded')
            THEN facts - 'name' - 'title'
        ELSE '{}'::jsonb
    END
$$;

-- The foreign key clears group_id in the deleting transaction. Scrub that same row version.
CREATE OR REPLACE FUNCTION erase_group_audit_details() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.details := erased_group_details(NEW.event_kind, NEW.details);
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER erase_group_audit_details
    BEFORE UPDATE OF group_id ON audit_events
    FOR EACH ROW WHEN (OLD.group_id IS NOT NULL AND NEW.group_id IS NULL)
    EXECUTE FUNCTION erase_group_audit_details();

-- Older deletions have already lost their link. Only these kinds identify a group event.
UPDATE audit_events
SET details = erased_group_details(event_kind, details)
WHERE group_id IS NULL AND details <> '{}' AND (
    event_kind LIKE 'group.%' OR event_kind LIKE 'note.%' OR event_kind LIKE 'tag.%'
    OR event_kind IN ('operator.file_opened', 'operator.file_downloaded')
);
