-- The id a dispute event's operator alert is queued under. Null asks for no alert: demo rows, and
-- the rows stored before alerts existed.
ALTER TABLE billing_dispute_events ADD COLUMN IF NOT EXISTS alert_id UUID UNIQUE;
