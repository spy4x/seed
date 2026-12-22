-- spy4x/homelab#334: the request that queued a job, so each mail the job sends names it in its
-- X-Request-Id header and its send log line, and a mail server's entry leads to one request: the
-- request's id (always the server's own) and the client's address. `NULL` for a job no request
-- queued. The nightly cleanup removes processed rows, and these values with them, after a week.
ALTER TABLE outbox_events ADD COLUMN request_id TEXT;
ALTER TABLE outbox_events ADD COLUMN client_ip TEXT;
