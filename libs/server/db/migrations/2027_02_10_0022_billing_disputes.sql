-- A provider can retry a delivery or issue another event for the same transition.
CREATE TABLE IF NOT EXISTS billing_dispute_events (
    event_id TEXT PRIMARY KEY,
    dispute_id TEXT NOT NULL,
    phase TEXT NOT NULL CHECK (phase IN ('created', 'closed')),
    occurred_at TIMESTAMPTZ NOT NULL,
    charge_id TEXT NOT NULL,
    payment_intent_id TEXT,
    status TEXT NOT NULL,
    evidence_due_by TIMESTAMPTZ,
    UNIQUE (dispute_id, phase)
);

-- A close wins regardless of delivery order. Either event can supply the payment intent.
CREATE OR REPLACE VIEW billing_disputes AS
SELECT dispute_id, COALESCE(c.charge_id, o.charge_id) AS charge_id,
       COALESCE(c.payment_intent_id, o.payment_intent_id) AS payment_intent_id,
       COALESCE(c.phase, o.phase) AS phase, COALESCE(c.status, o.status) AS status,
       COALESCE(c.occurred_at, o.occurred_at) AS occurred_at,
       CASE WHEN c.event_id IS NULL THEN o.evidence_due_by END AS evidence_due_by
FROM (SELECT * FROM billing_dispute_events WHERE phase = 'created') o
FULL JOIN (SELECT * FROM billing_dispute_events WHERE phase = 'closed') c USING (dispute_id);
