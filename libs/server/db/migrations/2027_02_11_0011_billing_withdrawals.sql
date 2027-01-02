-- Statutory 14-day contract withdrawals submitted by group owners. One row per group and
-- contract, so repeat submissions stay idempotent and return the original receipt.
CREATE TABLE billing_withdrawals (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
    contract_kind TEXT NOT NULL CHECK (contract_kind IN ('subscription', 'purchase')),
    contract_id TEXT NOT NULL,
    buyer_name TEXT NOT NULL,
    buyer_email TEXT NOT NULL,
    statement TEXT NOT NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (group_id, contract_kind, contract_id)
);

CREATE INDEX idx_billing_withdrawals_group_id ON billing_withdrawals (group_id);
CREATE INDEX idx_billing_withdrawals_user_id ON billing_withdrawals (user_id);
