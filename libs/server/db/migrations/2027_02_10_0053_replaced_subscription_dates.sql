-- When a replaced subscription first became active and was canceled, so the dashboard still counts
-- both after the group subscribes again. Earlier replacements kept no dates, so their rows stay
-- empty and are never counted.
ALTER TABLE billing_replaced_subscriptions
    ADD COLUMN ever_active BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN active_since TIMESTAMPTZ,
    ADD COLUMN canceled_at TIMESTAMPTZ;
