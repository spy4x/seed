-- A second paying subscription of one group (spy4x/seed#1793).
--
-- Existing data is not touched. When a webhook brings a trialing or active subscription for a group
-- that already holds a different one that pays, the group keeps the one it holds and the newcomer is
-- a duplicate: an owner who paid two checkouts opened side by side.

-- One row per duplicate, written in the webhook's transaction with the worker's job that cancels the
-- duplicate at once and refunds its newest payment in full. A job in outbox_events carries no
-- payload, so the job points at this row by id. The row is the record of what was done: the job
-- stamps each step it finishes, so a retry skips it. The provider's subscription id is unique, so a
-- resent event writes no second row and queues no second job. The row outlives its group, with the
-- group id emptied: the money is real, so the job still cancels and refunds.
CREATE TABLE billing_duplicate_subscriptions (
    id UUID PRIMARY KEY,
    group_id UUID REFERENCES groups(id) ON DELETE SET NULL,
    provider_subscription_id VARCHAR(255) NOT NULL UNIQUE,
    provider_customer_id VARCHAR(255) NOT NULL,
    detected_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    -- When the provider ended the duplicate; `NULL` until then.
    canceled_at TIMESTAMPTZ,
    -- The provider's refund of the duplicate's newest payment and when it was made; both `NULL`
    -- until then, and for good when there was nothing to refund (a trial, or a refunded payment).
    refund_id VARCHAR(255),
    refunded_at TIMESTAMPTZ
);
