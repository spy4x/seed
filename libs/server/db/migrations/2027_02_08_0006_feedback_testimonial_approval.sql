ALTER TABLE feedback
    ADD COLUMN testimonial_approved BOOLEAN NOT NULL DEFAULT false,
    ADD CONSTRAINT feedback_testimonial_consent_check CHECK (NOT testimonial_approved OR may_quote);
