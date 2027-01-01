-- Allows zero-amount rows in referral_credits so a side settled without credit (zero first payment
-- or payment currency differing from the plan currency) is recorded with credited_at set and never
-- retried.
ALTER TABLE referral_credits
    DROP CONSTRAINT referral_credits_amount_check,
    ADD CONSTRAINT referral_credits_amount_check CHECK (amount >= 0);
