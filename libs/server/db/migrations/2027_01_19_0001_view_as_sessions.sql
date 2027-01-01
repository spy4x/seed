-- #583: an operator's read-only "view as" session of a person. The session itself is an ordinary
-- `auth_sessions` row of the person; this row marks it as a view and names the operator.
-- 49 = a view started, 50 = a view ended, both on the person with `identifier` `operator:<id>`.
-- 48 stays valid for the operator token's MCP call (#1906).
CREATE TABLE view_as_sessions (
    session_id INT4 PRIMARY KEY REFERENCES auth_sessions (id) ON DELETE CASCADE,
    -- The person, kept here so the end row can name them after the session row is gone.
    user_id INT4 NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    operator_id INT4 NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- A view lasts what it was given at its start: a validation that would slide it keeps it.
CREATE FUNCTION keep_view_as_expiry() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM view_as_sessions WHERE session_id = NEW.id) THEN
        NEW.expires_at := OLD.expires_at;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER auth_sessions_view_as_expiry
    BEFORE UPDATE OF expires_at ON auth_sessions
    FOR EACH ROW WHEN (NEW.expires_at > OLD.expires_at)
    EXECUTE FUNCTION keep_view_as_expiry();

-- A view's session that stops being active (signed out, expired) ends the view.
CREATE FUNCTION end_view_as_of_session() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM view_as_sessions WHERE session_id = NEW.id;
    RETURN NULL;
END;
$$;

CREATE TRIGGER auth_sessions_view_as_end
    AFTER UPDATE OF status ON auth_sessions
    FOR EACH ROW WHEN (OLD.status = 1 AND NEW.status <> 1)
    EXECUTE FUNCTION end_view_as_of_session();

-- Every way a view ends deletes its row, once: the end row is written here, so no path can skip
-- or repeat it. A deleted operator signs the session out too; a deleted person writes no row.
CREATE FUNCTION write_view_as_ended() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE auth_sessions SET status = 3 WHERE id = OLD.session_id AND status = 1;
    INSERT INTO auth_audits (user_id, event_type, identifier)
    SELECT id, 50, 'operator:' || OLD.operator_id FROM users WHERE id = OLD.user_id;
    RETURN NULL;
END;
$$;

CREATE TRIGGER view_as_sessions_ended
    AFTER DELETE ON view_as_sessions
    FOR EACH ROW EXECUTE FUNCTION write_view_as_ended();

ALTER TABLE auth_audits
    DROP CONSTRAINT auth_audits_event_type_check,
    ADD CONSTRAINT auth_audits_event_type_check
        CHECK (event_type = ANY (ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50]))
        NOT VALID;
ALTER TABLE auth_audits VALIDATE CONSTRAINT auth_audits_event_type_check;
