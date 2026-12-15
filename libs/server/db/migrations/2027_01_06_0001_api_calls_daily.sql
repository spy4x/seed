-- How many requests each group's API tokens sent to the token API, per UTC day. Counts only: no
-- path, body or token. The token API adds one per request with an upsert on the key, so a request
-- never reads the row first. The worker's nightly cleanup deletes the days past the overview's
-- longest range and the period before it. The rows go with their group.
CREATE TABLE api_calls_daily (
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    calls INT4 NOT NULL,
    PRIMARY KEY (group_id, day)
);
