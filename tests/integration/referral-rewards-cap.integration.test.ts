/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { type Plan, ReferralCreditState, ReferralSide, ReferralStatus } from "@domain/billing"
import { readAdminReferrals } from "@server/billing/referrals.ts"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../libs/domain/billing/test-plans.ts"
import {
  creditsOf,
  DAY_31,
  HOUR,
  HOUR_LATER,
  PAID_AT,
  payment,
  referral,
  statusOf,
  withRewards,
} from "./referral-rewards-setup.ts"

const PENDING = [ReferralStatus.Pending, null]
const REWARDED = [ReferralStatus.Rewarded, null]

const FOUNDING_PLAN: Plan = {
  ...TEST_PRO_PLAN,
  id: `launch`,
  yearlyAmount: 9000,
  founding: { places: 100, amount: 300, yearlyAmount: 3000 },
}
const FOUNDING_PLANS = [...TEST_PLANS, FOUNDING_PLAN]

Deno.test("a per-member plan with 50 members credits one member's monthly price on both sides", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    await sql`UPDATE subscriptions SET quantity = 50`
    stripe.payments.set(`a-friend`, payment({ amount: 45_000 }))
    stripe.payments.set(`a-referrer`, payment({ amount: 45_000 }))
    await runAt(HOUR_LATER)
    await runAt(DAY_31)
    expect(stripe.balances()).toEqual({ "a-friend": 900, "a-referrer": 900 })
    expect(await creditsOf(sql, id)).toEqual([
      { side: ReferralSide.Friend, creditedAt: HOUR_LATER, failedAt: null, amount: `900` },
      { side: ReferralSide.Referrer, creditedAt: DAY_31, failedAt: null, amount: `900` },
    ])
    expect(await statusOf(sql, id)).toEqual(REWARDED)
  })
})

Deno.test("a discounted first payment below one member's monthly price caps each side at its own payment", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const regular = await referral(sql, stripe, `reg`)
    const founding = await referral(sql, stripe, `fnd`)
    stripe.payments.set(`reg-friend`, payment({ amount: 400 }))
    stripe.payments.set(`reg-referrer`, payment({ amount: 600 }))
    await sql`
      UPDATE subscriptions SET plan_id = 'launch', founding = TRUE
      WHERE group_id IN (${founding.friend}, ${founding.referrer})
    `
    stripe.payments.set(`fnd-friend`, payment({ amount: 200 }))
    stripe.payments.set(`fnd-referrer`, payment({ amount: 500 }))
    await runAt(HOUR_LATER, { plans: FOUNDING_PLANS })
    await runAt(DAY_31, { plans: FOUNDING_PLANS })
    expect(stripe.balances()).toEqual({
      "reg-friend": 400,
      "reg-referrer": 600,
      "fnd-friend": 200,
      "fnd-referrer": 300,
    })
    expect(await statusOf(sql, regular.id)).toEqual(REWARDED)
    expect(await statusOf(sql, founding.id)).toEqual(REWARDED)
  })
})

Deno.test("a zero or negative first payment settles without calling the provider and never retries", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const zeroFriend = await referral(sql, stripe, `zf`)
    const zeroReferrer = await referral(sql, stripe, `zr`)
    const negative = await referral(sql, stripe, `neg`)
    stripe.payments.set(`zf-friend`, payment({ amount: 0 }))
    stripe.payments.set(`zr-referrer`, payment({ amount: 0 }))
    stripe.payments.set(`neg-friend`, payment({ amount: -100 }))

    await runAt(HOUR_LATER)
    expect(stripe.balances()).toEqual({ "zr-friend": 900 })
    expect(await creditsOf(sql, zeroFriend.id)).toEqual([
      { side: ReferralSide.Friend, creditedAt: HOUR_LATER, failedAt: null, amount: `0` },
    ])
    expect(await creditsOf(sql, negative.id)).toEqual([
      { side: ReferralSide.Friend, creditedAt: HOUR_LATER, failedAt: null, amount: `0` },
    ])
    // `first_paid_at` is still stored so the referrer settles 31 days later independently.
    const [stored] = await sql`
      SELECT first_paid_at, paid_customer_id FROM referrals WHERE id = ${zeroFriend.id}
    `
    expect(stored).toEqual({ firstPaidAt: PAID_AT, paidCustomerId: `zf-friend` })

    // A later run does not retry the settled zero-amount sides.
    stripe.reads.length = 0
    await runAt(new Date(HOUR_LATER.getTime() + HOUR))
    expect(stripe.reads).toEqual([])
    expect(stripe.sent).toHaveLength(1)

    await runAt(DAY_31)
    expect(stripe.balances()).toEqual({
      "zf-referrer": 900,
      "zr-friend": 900,
      "neg-referrer": 900,
    })
    expect(await creditsOf(sql, zeroReferrer.id)).toEqual([
      { side: ReferralSide.Friend, creditedAt: HOUR_LATER, failedAt: null, amount: `900` },
      { side: ReferralSide.Referrer, creditedAt: DAY_31, failedAt: null, amount: `0` },
    ])
    expect(await statusOf(sql, zeroFriend.id)).toEqual(REWARDED)
    expect(await statusOf(sql, zeroReferrer.id)).toEqual(REWARDED)
    expect(await statusOf(sql, negative.id)).toEqual(REWARDED)
    expect(stripe.sent.map(({ customerId }) => customerId).sort()).toEqual([
      `neg-referrer`,
      `zf-referrer`,
      `zr-friend`,
    ])

    // Admin read returns the settled zero-amount credit cleanly as Granted.
    const admin = await readAdminReferrals(sql, zeroFriend.friend)
    expect(admin.referredBy?.credits).toEqual([
      { side: ReferralSide.Friend, amount: 0, currency: `EUR`, state: ReferralCreditState.Granted },
      {
        side: ReferralSide.Referrer,
        amount: 900,
        currency: `EUR`,
        state: ReferralCreditState.Granted,
      },
    ])
  })
})

Deno.test("a mismatched currency logs a warning, settles with zero, and never retries", async () => {
  await withRewards(async ({ sql, stripe, logs, runAt }) => {
    const mismatchFriend = await referral(sql, stripe, `mf`)
    const mismatchReferrer = await referral(sql, stripe, `mr`)
    const lowerCase = await referral(sql, stripe, `lc`)
    stripe.payments.set(`mf-friend`, payment({ amount: 900, currency: `USD` }))
    stripe.payments.set(`mr-referrer`, payment({ amount: 900, currency: `USD` }))
    stripe.payments.set(`lc-friend`, payment({ amount: 900, currency: `eur` }))

    await runAt(HOUR_LATER)
    expect(stripe.balances()).toEqual({ "mr-friend": 900, "lc-friend": 900 })
    expect(await creditsOf(sql, mismatchFriend.id)).toEqual([
      { side: ReferralSide.Friend, creditedAt: HOUR_LATER, failedAt: null, amount: `0` },
    ])
    expect(logs).toContainEqual(expect.objectContaining({
      level: `warn`,
      referralId: mismatchFriend.id,
      side: `friend`,
      paymentCurrency: `USD`,
      planCurrency: `EUR`,
    }))

    // Settled side is not read or retried again.
    stripe.reads.length = 0
    await runAt(new Date(HOUR_LATER.getTime() + HOUR))
    expect(stripe.reads).toEqual([])

    await runAt(DAY_31)
    expect(stripe.balances()).toEqual({
      "mf-referrer": 900,
      "mr-friend": 900,
      "lc-friend": 900,
      "lc-referrer": 900,
    })
    expect(await creditsOf(sql, mismatchReferrer.id)).toEqual([
      { side: ReferralSide.Friend, creditedAt: HOUR_LATER, failedAt: null, amount: `900` },
      { side: ReferralSide.Referrer, creditedAt: DAY_31, failedAt: null, amount: `0` },
    ])
    expect(logs).toContainEqual(expect.objectContaining({
      level: `warn`,
      referralId: mismatchReferrer.id,
      side: `referrer`,
      paymentCurrency: `USD`,
      planCurrency: `EUR`,
    }))
    expect(await statusOf(sql, mismatchFriend.id)).toEqual(REWARDED)
    expect(await statusOf(sql, mismatchReferrer.id)).toEqual(REWARDED)
    expect(await statusOf(sql, lowerCase.id)).toEqual(REWARDED)
  })
})

Deno.test("a member count change during the read does not block or change the credit", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { friend } = await referral(sql, stripe)
    let done = false
    stripe.onRead(async () => {
      if (done) return
      done = true
      await sql`UPDATE subscriptions SET quantity = 5 WHERE group_id = ${friend}`
    })
    await runAt(HOUR_LATER)
    expect(done).toBe(true)
    expect(stripe.balances()).toEqual({ "a-friend": 900 })
  })
})

Deno.test("a failed second update in send rolls the referral status back to pending", async () => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const { id } = await referral(sql, stripe)
    await runAt(HOUR_LATER)
    await sql`
      CREATE FUNCTION fail_credit_update() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'credit update failed';
      END;
      $$
    `
    await sql`
      CREATE TRIGGER fail_credit_update_trg
      BEFORE UPDATE ON referral_credits
      FOR EACH ROW EXECUTE FUNCTION fail_credit_update()
    `
    await expect(runAt(DAY_31)).rejects.toThrow(`credit update failed`)
    expect(await statusOf(sql, id)).toEqual(PENDING)
    expect((await creditsOf(sql, id))[1].creditedAt).toBeNull()

    await sql`DROP TRIGGER fail_credit_update_trg ON referral_credits`
    await runAt(DAY_31)
    expect(await statusOf(sql, id)).toEqual(REWARDED)
    expect((await creditsOf(sql, id))[1].creditedAt).toEqual(DAY_31)
  })
})
