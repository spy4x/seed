-- The daily gift endings job (`billing.gift-endings`). `end_warned_at` is when it queued the mail
-- that tells the group's owner the gift ends within seven days; set once, so a gift is warned once.
ALTER TABLE billing_gifts ADD COLUMN end_warned_at TIMESTAMPTZ;

-- 43 = a gift reached its end date. Nobody acted, so the row is on the group owner's trail; the job,
-- or the next gift, writes it once when it sets `ended_at` to the end date.
ALTER TABLE auth_audits
    DROP CONSTRAINT auth_audits_event_type_check,
    ADD CONSTRAINT auth_audits_event_type_check
        CHECK (event_type = ANY (ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43]))
        NOT VALID;
ALTER TABLE auth_audits VALIDATE CONSTRAINT auth_audits_event_type_check;
