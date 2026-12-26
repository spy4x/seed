-- SUBSCRIBERS_SEND_RECIPIENTS_POSTGRES_SCHEMA from @spy4x/server/subscribers/postgres.
-- The log also reads subscriber_sends.recipients for sends started before this migration.
CREATE TABLE subscriber_send_recipients (
  list_id text NOT NULL,
  issue text NOT NULL,
  mark text NOT NULL,
  PRIMARY KEY (list_id, issue, mark),
  FOREIGN KEY (list_id, issue) REFERENCES subscriber_sends (list_id, issue) ON DELETE CASCADE
);
