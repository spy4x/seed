-- The date the provider ends a subscription on. Stripe's portal sets it and leaves
-- cancel_at_period_end false in flexible billing mode; NULL when no date is set. A row stored before
-- this column gets its date at its next event.

ALTER TABLE subscriptions ADD COLUMN cancel_at TIMESTAMPTZ;

ALTER TABLE user_subscriptions ADD COLUMN cancel_at TIMESTAMPTZ;
