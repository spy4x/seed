-- @spy4x/server 1.148.0 holds a newsletter issue's send lock as a row here instead of a session
-- advisory lock (SUBSCRIBERS_SEND_LOCKS_POSTGRES_SCHEMA). Without the table every issue send fails.
-- A crashed sender frees the issue once `expires_at` passes.
CREATE TABLE IF NOT EXISTS subscriber_send_locks (
  list_id text NOT NULL,
  issue text NOT NULL,
  owner text NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (list_id, issue)
);
