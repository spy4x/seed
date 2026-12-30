-- The last step of a restore (docs/restore.md): ends every session, token, code and open request
-- in the restored database, so nothing that was taken away after the backup works again. People
-- sign in again and devices refresh their group copies. `backup restore` runs it; after a plain
-- `pg_restore`, run it with psql.
--
-- One transaction, safe to run again. It leaves each row as the app leaves one it ends, and no
-- audit row is changed or deleted. The app's migrations run later, so a table that came after the
-- backup is skipped and its count is empty.
--
-- tests/restore-access.test.ts fails when a table of the schema is neither here nor listed there
-- as giving no access.
\set ON_ERROR_STOP on
\pset footer off
BEGIN;

CREATE TEMP TABLE ended_access (place INT, "Ended" TEXT, "Count" BIGINT) ON COMMIT DROP;

DO $$
DECLARE
    step RECORD;
    ended BIGINT;
    restored_at BIGINT := (extract(epoch FROM now()) * 1000000)::bigint;
BEGIN
    -- A device can be ahead of the backup. Give each restore a fresh position in microseconds
    -- so the next hint reaches it, and require a full read even after writes catch up.
    -- Older backups gain the history floor in migration 2026_12_11_0002.
    IF EXISTS (
        SELECT FROM pg_attribute
        WHERE attrelid = to_regclass('groups') AND attname = 'changes_oldest_sequence'
    ) THEN
        UPDATE groups
        SET next_change_sequence = GREATEST(next_change_sequence, restored_at) + 1,
            changes_oldest_sequence = GREATEST(next_change_sequence, restored_at);
    END IF;

    FOR step IN
        SELECT * FROM (VALUES
            -- Before the sessions: its trigger ends the session and writes the audit row.
            (1, 'View-as sessions', 'view_as_sessions',
                'DELETE FROM view_as_sessions'),
            (2, 'Sessions', 'auth_sessions',
                'UPDATE auth_sessions SET status = 3 WHERE status = 1'),
            (3, 'API tokens and connected apps', 'api_tokens',
                'UPDATE api_tokens SET revoked_at = now() WHERE revoked_at IS NULL'),
            (4, 'Blog upload tokens', 'blog_upload_tokens',
                'UPDATE blog_upload_tokens SET revoked_at = now() WHERE revoked_at IS NULL'),
            (5, 'Operator tokens', 'operator_tokens',
                'UPDATE operator_tokens SET revoked_at = now() WHERE revoked_at IS NULL'),
            -- `revoked` marks a grant as ended and `attempt` counts failures: both only refuse.
            (6, 'Records of connected apps', 'mcp_oauth',
                'DELETE FROM mcp_oauth WHERE kind NOT IN (''revoked'', ''attempt'')'),
            (7, 'Codes', 'auth_challenges',
                'DELETE FROM auth_challenges'),
            (8, 'Password resets', 'password_reset_requests',
                'DELETE FROM password_reset_requests'),
            (9, 'Sign-ins by code', 'sign_in_code_requests',
                'DELETE FROM sign_in_code_requests'),
            (10, 'Email changes', 'email_changes',
                'DELETE FROM email_changes'),
            (11, 'Email codes', 'email_code_requests',
                'DELETE FROM email_code_requests'),
            (12, 'Sign-up codes', 'sign_up_code_requests',
                'DELETE FROM sign_up_code_requests'),
            (13, 'Sign-ups', 'sign_up_requests',
                'DELETE FROM sign_up_requests'),
            (14, 'Guest switches', 'guest_switches',
                'DELETE FROM guest_switches'),
            (15, 'Open invitations', 'group_invitations',
                'UPDATE group_invitations SET revoked_at = now()
                 WHERE revoked_at IS NULL AND declined_at IS NULL AND uses < max_uses
                     AND expires_at > now()'),
            -- A device signed out since then would get the account's notifications again.
            (16, 'Push subscriptions', 'user_push_tokens',
                'UPDATE user_push_tokens SET deleted_at = now(), updated_at = now()
                 WHERE deleted_at IS NULL')
        ) AS steps (place, what, tbl, statement)
        ORDER BY place
    LOOP
        ended := NULL;
        IF to_regclass(step.tbl) IS NOT NULL THEN
            -- Before migration 2026_10_30_0001 a token was revoked by deleting its row.
            IF step.tbl = 'api_tokens' AND NOT EXISTS (
                SELECT FROM pg_attribute
                WHERE attrelid = to_regclass(step.tbl) AND attname = 'revoked_at'
            ) THEN
                step.statement := 'DELETE FROM api_tokens';
            END IF;
            EXECUTE step.statement;
            GET DIAGNOSTICS ended = ROW_COUNT;
        END IF;
        INSERT INTO ended_access VALUES (step.place, step.what, ended);
    END LOOP;
END;
$$;

SELECT "Ended", "Count" FROM ended_access ORDER BY place;

COMMIT;
