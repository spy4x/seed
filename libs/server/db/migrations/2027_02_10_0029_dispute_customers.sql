-- How much is disputed, whose payment it was and when it was paid. A dispute event names only its
-- charge, so the customer and the date are read from the provider after the event is stored: a row
-- without `charged_at` has not been filled in yet, and a charge can have no customer.
ALTER TABLE billing_dispute_events
    ADD COLUMN IF NOT EXISTS disputed_amount BIGINT,
    ADD COLUMN IF NOT EXISTS disputed_currency TEXT,
    ADD COLUMN IF NOT EXISTS disputed_decimals SMALLINT,
    ADD COLUMN IF NOT EXISTS customer_id TEXT,
    ADD COLUMN IF NOT EXISTS charged_at TIMESTAMPTZ;

-- A close wins regardless of delivery order. Either event can supply the payment intent, the
-- customer and the payment date. The amount, its currency and its decimals come from one event.
CREATE OR REPLACE VIEW billing_disputes AS
SELECT dispute_id, COALESCE(c.charge_id, o.charge_id) AS charge_id,
       COALESCE(c.payment_intent_id, o.payment_intent_id) AS payment_intent_id,
       COALESCE(c.phase, o.phase) AS phase, COALESCE(c.status, o.status) AS status,
       COALESCE(c.occurred_at, o.occurred_at) AS occurred_at,
       CASE WHEN c.event_id IS NULL THEN o.evidence_due_by END AS evidence_due_by,
       COALESCE(c.disputed_amount, o.disputed_amount) AS disputed_amount,
       CASE WHEN c.disputed_amount IS NULL THEN o.disputed_currency ELSE c.disputed_currency END
           AS disputed_currency,
       CASE WHEN c.disputed_amount IS NULL THEN o.disputed_decimals ELSE c.disputed_decimals END
           AS disputed_decimals,
       COALESCE(c.customer_id, o.customer_id) AS customer_id,
       COALESCE(c.charged_at, o.charged_at) AS charged_at
FROM (SELECT * FROM billing_dispute_events WHERE phase = 'created') o
FULL JOIN (SELECT * FROM billing_dispute_events WHERE phase = 'closed') c USING (dispute_id);
