-- When the referred group first paid (`first_paid_at`) and the provider's customer that paid
-- (`paid_customer_id`). Both are written once: the referrer's reward waits 31 days from that date and
-- reads the same customer's payment again, whoever owns the group by then.
ALTER TABLE referrals
    ADD COLUMN first_paid_at TIMESTAMPTZ,
    ADD COLUMN paid_customer_id VARCHAR(255);

-- A referral's reward for one side: a credit on that customer's balance at the payment provider.
-- `side` is `ReferralSide` in libs/domain/billing: 1 = friend, 2 = referrer. The row is written
-- before the provider is called, with exactly what is sent, so a retry sends the same. `credited_at`
-- and `provider_credit_id` say the provider confirmed it. `failed_at` says it never did in time: the
-- credit may or may not exist, and an operator settles it by hand. `amount` is in the currency's
-- smallest unit.
CREATE TABLE referral_credits (
    referral_id UUID NOT NULL REFERENCES referrals(id) ON DELETE CASCADE,
    side SMALLINT NOT NULL,
    customer_id VARCHAR(255) NOT NULL,
    amount BIGINT NOT NULL,
    currency TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    credited_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ,
    provider_credit_id VARCHAR(255),
    PRIMARY KEY (referral_id, side),
    CONSTRAINT referral_credits_side_check CHECK (side IN (1, 2)),
    CONSTRAINT referral_credits_amount_check CHECK (amount > 0)
);
