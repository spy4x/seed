-- Canceled subscriptions replaced by another. A late payment for one must never queue a refund.
CREATE TABLE billing_replaced_subscriptions (
    group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
    user_id INT4 REFERENCES users(id) ON DELETE CASCADE,
    provider_subscription_id VARCHAR(255) NOT NULL,
    CHECK (num_nonnulls(group_id, user_id) = 1),
    UNIQUE (group_id, provider_subscription_id),
    UNIQUE (user_id, provider_subscription_id)
);
