-- Every removal sets deleted_at. Keep the history row without its push address or keys.
CREATE OR REPLACE FUNCTION erase_deleted_push_credentials() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.endpoint := '';
    NEW.auth := '';
    NEW.p256dh := '';
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER erase_deleted_push_credentials
    BEFORE UPDATE OF deleted_at ON user_push_tokens
    FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_deleted_push_credentials();

UPDATE user_push_tokens
SET endpoint = '', auth = '', p256dh = ''
WHERE deleted_at IS NOT NULL;
