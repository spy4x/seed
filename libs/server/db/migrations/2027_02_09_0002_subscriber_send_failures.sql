-- SUBSCRIBERS_SEND_FAILURES_POSTGRES_SCHEMA from @spy4x/server/subscribers/postgres: the
-- addresses the mail server refused for an issue. Without the table every issue send fails.
CREATE TABLE subscriber_send_failures (
  list_id text NOT NULL,
  issue text NOT NULL,
  mark text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('permanent', 'temporary')),
  attempt bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (list_id, issue, mark),
  FOREIGN KEY (list_id, issue) REFERENCES subscriber_sends (list_id, issue) ON DELETE CASCADE
);
