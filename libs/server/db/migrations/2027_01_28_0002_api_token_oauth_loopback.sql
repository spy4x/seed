-- #2573: a new approval of an OAuth client replaces the person's earlier one for the same group once
-- it is used, but never for a client that receives its code on the person's own device
-- (`http://localhost`, `http://127.0.0.1` or `http://[::1]`): two devices then hold one client id.
-- `oauth_loopback` says which kind an approval is. An approval from before this column does not
-- know, so it counts as a loopback one and nothing replaces it.
ALTER TABLE api_tokens ADD COLUMN oauth_loopback BOOLEAN;
UPDATE api_tokens SET oauth_loopback = true WHERE oauth_client_id IS NOT NULL;
ALTER TABLE api_tokens ADD CONSTRAINT api_tokens_oauth_loopback_check
    CHECK ((oauth_client_id IS NULL) = (oauth_loopback IS NULL));

-- 51 and 52: a person approved an app, and an approval ended (`AuthAuditEventType`).
ALTER TABLE auth_audits
    DROP CONSTRAINT auth_audits_event_type_check,
    ADD CONSTRAINT auth_audits_event_type_check
        CHECK (event_type = ANY (ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52]))
        NOT VALID;
ALTER TABLE auth_audits VALIDATE CONSTRAINT auth_audits_event_type_check;
