-- A gift of a paid plan: an operator gives a group the plan free, with no provider and no card.
-- While a gift is not ended and its end date, if any, has not come, the group is on the gift's plan
-- (`effectivePlanId` in libs/domain/billing). Nothing runs at the end date: the plan check compares
-- it with the clock. `given_by` and `ended_by` have no foreign key, like `admin_billing_actions`,
-- so the row outlives the operator; it goes with its group.
CREATE TABLE billing_gifts (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    plan_id VARCHAR(64) NOT NULL,
    reason TEXT NOT NULL,
    given_by INT4 NOT NULL,
    given_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    ended_by INT4,
    end_note TEXT,
    CONSTRAINT billing_gifts_reason_check CHECK (length(btrim(reason)) BETWEEN 1 AND 200),
    CONSTRAINT billing_gifts_end_note_check CHECK (end_note IS NULL OR length(end_note) <= 200),
    CONSTRAINT billing_gifts_ends_at_check CHECK (ends_at IS NULL OR ends_at > given_at)
);

-- At most one gift per group that is not ended. A gift past its end date with no `ended_at` still
-- counts here; giving a new one sets its `ended_at` first.
CREATE UNIQUE INDEX idx_billing_gifts_open ON billing_gifts (group_id) WHERE ended_at IS NULL;

-- 41 = an operator gave a group a paid plan free, 42 = an operator ended a gift. Each row is on the
-- operator's own trail; `identifier` names the group, the gift and the reason or note.
ALTER TABLE auth_audits
    DROP CONSTRAINT auth_audits_event_type_check,
    ADD CONSTRAINT auth_audits_event_type_check
        CHECK (event_type = ANY (ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42]))
        NOT VALID;
ALTER TABLE auth_audits VALIDATE CONSTRAINT auth_audits_event_type_check;
