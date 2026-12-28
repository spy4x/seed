-- When a group began paying and when it cancelled, so the operator dashboard can count paying
-- groups that are new or cancelled this week.
--
-- `active_since` is the provider's event time at which the held subscription first became active:
-- it is written exactly when `ever_active` turns true and kept while the same subscription is held.
-- No backfill: the times of past events are not stored, so a row that already paid keeps `NULL`,
-- read as "paid before this was recorded", and never counts as new.
--
-- `canceled_at` is the provider's event time at which the held subscription was first reported
-- canceled (status 4); a later canceled event keeps it and any other status clears it. A row
-- already canceled takes its newest event's time, the best one stored. No CHECK constraint ties it
-- to the status; the webhook keeps the two in step.

ALTER TABLE subscriptions ADD COLUMN active_since TIMESTAMPTZ;

ALTER TABLE subscriptions ADD COLUMN canceled_at TIMESTAMPTZ;

UPDATE subscriptions SET canceled_at = provider_event_at WHERE status = 4;
