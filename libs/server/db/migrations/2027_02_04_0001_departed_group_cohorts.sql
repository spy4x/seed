-- Groups removed for good, counted by the UTC week they signed up in (`week_of`, its Monday), so the
-- dashboard's sign-up weeks keep them. `week` 0 counts all of them; week n those active in the seven
-- days that start 7 * n days after `week_of`. Counts only, no group or user id: the rows outlive an
-- account's deletion.
--
-- Starts empty: a group removed before this migration left nothing to count.
CREATE TABLE departed_group_cohorts (
    week_of DATE NOT NULL,
    week SMALLINT NOT NULL,
    groups INTEGER NOT NULL,
    PRIMARY KEY (week_of, week),
    CONSTRAINT departed_group_cohorts_week_check CHECK (week >= 0),
    CONSTRAINT departed_group_cohorts_groups_check CHECK (groups > 0)
);
