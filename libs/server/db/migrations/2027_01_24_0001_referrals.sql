-- A group's referral link: `/r/<code>` on the web app. The code is a UUID made by the application
-- the first time someone who manages the group's billing opens its Billing tab. It is no secret: it
-- only says which group a sign-up came through. It goes with its group.
CREATE TABLE referral_links (
    group_id UUID PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
    code UUID NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL
);

-- A sign-up through a referral link: the first group the new account made (`referred_group_id`)
-- was referred by the link's group. A group is referred at most once. `status` is
-- `ReferralStatus` in libs/domain/billing: 1 = pending, 2 = rewarded, 3 = refused, 4 = revoked;
-- `status_reason` says why a referral was refused or revoked. Both groups' rows go with either.
CREATE TABLE referrals (
    id UUID PRIMARY KEY,
    referrer_group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    referred_group_id UUID NOT NULL UNIQUE REFERENCES groups(id) ON DELETE CASCADE,
    status SMALLINT NOT NULL,
    status_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT referrals_not_self_check CHECK (referrer_group_id <> referred_group_id),
    CONSTRAINT referrals_status_check CHECK (status IN (1, 2, 3, 4))
);

-- The admin app lists a group's referrals by date.
CREATE INDEX idx_referrals_referrer ON referrals (referrer_group_id, created_at);
