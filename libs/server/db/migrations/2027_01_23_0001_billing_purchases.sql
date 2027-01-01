-- One-time purchases (spy4x/seed#584).
--
-- Existing data is not touched. The provider reports a paid one-time checkout as a new event type
-- (6), so billing_events accepts it. Each paid checkout is one row, written in the webhook's
-- transaction. The checkout id is unique, so a resent event, or a second event about the same
-- checkout (a delayed payment arrives as completed, then as paid), writes no second row. A purchase
-- belongs to its group and goes with it.

ALTER TABLE billing_events
    DROP CONSTRAINT billing_events_event_type_check,
    ADD CONSTRAINT billing_events_event_type_check CHECK (event_type BETWEEN 1 AND 6);

CREATE TABLE billing_purchases (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    checkout_id TEXT NOT NULL UNIQUE,
    product_id TEXT NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    -- The provider's customer and payment; `NULL` when the provider names none.
    customer_id TEXT,
    payment_id TEXT,
    -- The amount paid in the currency's smallest unit, which has `decimals` digits after the point.
    amount BIGINT NOT NULL,
    currency TEXT NOT NULL,
    decimals SMALLINT NOT NULL,
    purchased_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX idx_billing_purchases_group_id ON billing_purchases (group_id);
