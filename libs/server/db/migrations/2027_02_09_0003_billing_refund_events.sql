-- The provider now reports refunds as a billing event of its own (7).
ALTER TABLE billing_events
    DROP CONSTRAINT billing_events_event_type_check,
    ADD CONSTRAINT billing_events_event_type_check CHECK (event_type BETWEEN 1 AND 7);
