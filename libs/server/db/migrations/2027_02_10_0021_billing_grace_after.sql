-- Older rows have no recovery history. Keep their existing grace start as the earliest safe date.
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS grace_after TIMESTAMPTZ;
ALTER TABLE user_subscriptions ADD COLUMN IF NOT EXISTS grace_after TIMESTAMPTZ;

UPDATE subscriptions SET grace_after = COALESCE(past_due_since, provider_event_at)
WHERE grace_after IS NULL;
UPDATE user_subscriptions SET grace_after = COALESCE(past_due_since, provider_event_at)
WHERE grace_after IS NULL;
