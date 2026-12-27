-- A person's own subscription (spy4x/seed#2244): a plan whose `subject` is a user is paid by one
-- person and belongs to their account, not to a group.
--
-- Existing data is not touched. The tables mirror `subscriptions` and `billing_customers`, keyed by
-- the person, so one person holds at most one personal subscription and one customer, beside those
-- of any group they own. A person's customer is never written to `billing_customers`, and a group's
-- never here, so an event is always about one of them.
CREATE TABLE user_billing_customers (
    user_id INT4 PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    provider_customer_id VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE UNIQUE INDEX idx_user_billing_customers_provider_customer_id
    ON user_billing_customers (provider_customer_id);

-- A person's subscription as the newest applied event left it. The columns mean what they mean in
-- `subscriptions`, and the same code writes both.
CREATE TABLE user_subscriptions (
    user_id INT4 PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    provider_subscription_id VARCHAR(255) NOT NULL,
    plan_id VARCHAR(64),
    status INT2 NOT NULL,
    current_period_end TIMESTAMPTZ,
    cancel_at_period_end BOOLEAN DEFAULT FALSE NOT NULL,
    provider_event_at TIMESTAMPTZ NOT NULL,
    provider_event_rank INT2 NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    past_due_since TIMESTAMPTZ,
    trial_end TIMESTAMPTZ,
    quantity INTEGER,
    ever_active BOOLEAN DEFAULT FALSE NOT NULL,
    provider_customer_id VARCHAR(255),
    billing_period INT2,
    active_since TIMESTAMPTZ,
    canceled_at TIMESTAMPTZ,
    CONSTRAINT user_subscriptions_status_check CHECK (status BETWEEN 1 AND 6),
    CONSTRAINT user_subscriptions_provider_event_rank_check
        CHECK (provider_event_rank BETWEEN 1 AND 3),
    CONSTRAINT user_subscriptions_past_due_since_check
        CHECK ((status = 3) = (past_due_since IS NOT NULL)),
    CONSTRAINT user_subscriptions_billing_period_check CHECK (billing_period IN (1, 2))
);

COMMENT ON COLUMN user_subscriptions.status IS
    '1=trialing, 2=active, 3=past_due, 4=canceled, 5=incomplete, 6=paused';

COMMENT ON COLUMN user_subscriptions.billing_period IS '1=month, 2=year';

-- The person who paid a duplicate of their personal subscription; `NULL` for a group's duplicate
-- and once the account is deleted.
ALTER TABLE billing_duplicate_subscriptions
    ADD COLUMN user_id INT4 REFERENCES users(id) ON DELETE SET NULL;
