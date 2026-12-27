-- One-time payments the provider refunded in full. A purchase whose payment is here gives nothing
-- (a plan sold for one payment ends) and stays listed as refunded. Kept apart from
-- billing_purchases, and with no foreign key, because the refund can be delivered before the
-- checkout it refunds: the purchase then lands already refunded. Every full refund the account
-- reports is stored, also one of a payment that is no purchase here.
CREATE TABLE billing_refunds (
    payment_id TEXT PRIMARY KEY,
    refunded_at TIMESTAMPTZ NOT NULL
);
