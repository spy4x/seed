-- A limited founding rate. One row is one place not available: held while its checkout is open,
-- kept for good once the subscription has been active (`settled_at`). `checked_at` is when the
-- release job last looked and kept it, so kept rows go to the back of its queue.
CREATE TABLE billing_founding_places (
    id UUID PRIMARY KEY,
    plan_id VARCHAR(64) NOT NULL,
    group_id UUID REFERENCES groups(id) ON DELETE SET NULL,
    checkout_ids TEXT[] NOT NULL DEFAULT '{}',
    checkout_key TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    subscription_id TEXT UNIQUE,
    settled_at TIMESTAMPTZ,
    checked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE (plan_id, group_id)
);

ALTER TABLE subscriptions ADD COLUMN founding BOOLEAN DEFAULT FALSE NOT NULL;
