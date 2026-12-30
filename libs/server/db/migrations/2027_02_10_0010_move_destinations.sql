-- An older API can still write a destination name during rollout or after rollback.
CREATE OR REPLACE FUNCTION omit_move_destination() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.details := NEW.details - 'groupName';
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER omit_move_destination
    BEFORE INSERT ON audit_events
    FOR EACH ROW WHEN (NEW.event_kind IN ('note.moved_out', 'group.data_moved_out')
        AND NEW.details ? 'groupName')
    EXECUTE FUNCTION omit_move_destination();

-- Historical rows have no destination id to identify which groups were private.
UPDATE audit_events
SET details = details - 'groupName'
WHERE event_kind IN ('note.moved_out', 'group.data_moved_out') AND details ? 'groupName';
