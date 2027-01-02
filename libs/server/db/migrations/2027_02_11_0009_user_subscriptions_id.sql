-- Give each personal subscription a UUID v7 id so outbox_events and admin-jobs
-- (`about: { userIn: 'user_subscriptions' }`) can reference it.
ALTER TABLE user_subscriptions
  ADD COLUMN IF NOT EXISTS id UUID NOT NULL DEFAULT uuidv7() UNIQUE;
