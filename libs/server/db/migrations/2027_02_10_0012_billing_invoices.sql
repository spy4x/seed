-- One successful invoice can arrive under several event ids. Historical events have no amounts.
CREATE TABLE IF NOT EXISTS billing_invoices (
    invoice_id TEXT PRIMARY KEY,
    event_id VARCHAR(255) NOT NULL UNIQUE REFERENCES billing_events(id),
    occurred_at TIMESTAMPTZ NOT NULL,
    customer_id TEXT,
    subscription_id TEXT,
    amount BIGINT NOT NULL,
    currency TEXT NOT NULL,
    decimals SMALLINT NOT NULL
);
