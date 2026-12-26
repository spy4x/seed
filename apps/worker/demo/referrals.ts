/**
 * The demo's referrals: one paying group's link, and the groups signed up through it, in every
 * status: a rewarded one, one an operator revoked, one the worker refused, and the youngest fake
 * groups still pending. The admin app's billing page lists them.
 *
 * @module
 */
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BILLING_AUDIT_EVENTS,
  billingAuditIdentifier,
  BillingPeriod,
  BillingStatus,
  findPlan,
  PRO_PLAN_ID,
  ReferralSide,
  ReferralStatus,
} from "@domain/billing"
import { periodCharge } from "@server/billing/fake-payments.ts"
import { DAY, type FakeDemoData, HOUR } from "./fake-data.ts"
import { type At, audit, insertAudits, OPERATOR_DESK, type SeededSubscription } from "./history.ts"

/** How many referred groups are still pending. */
const PENDING = 2
/** The referrer's credit follows the friend's first payment by this long. */
const REFERRER_WAIT = 31 * DAY
/** When the operator revoked the revoked one. */
const REVOKED_AGO = DAY

/** What became of the referred groups that paid, the oldest group first. */
const PAID = [
  { status: ReferralStatus.Rewarded, reason: null },
  {
    status: ReferralStatus.Revoked,
    reason: `One person runs both groups: the same name and address on both invoices.`,
  },
  { status: ReferralStatus.Refused, reason: `same_card` },
]

/** A group, by its index in `groups`, referred by another; `ago` is when, in minutes. */
export interface FakeReferral {
  referrer: number
  referred: number
  ago: number
  status: ReferralStatus
  reason: string | null
  /** The referred group's subscription, by its index, and its first payment; `null` for none. */
  paid: { subscription: number; ago: number } | null
}

/**
 * The first paying group refers the oldest other groups that paid long enough ago to be rewarded,
 * and the youngest groups, oldest first, each dated when it was made. None without a paying group.
 * A visitor's group is never seeded, so `writeReferrals` drops one.
 */
export function fakeReferrals(
  data: Pick<FakeDemoData, "groups" | "subscriptions">,
): FakeReferral[] {
  const paying = data.subscriptions.find((s) => s.status === BillingStatus.Active)
  if (!paying) return []
  const referrer = paying.group
  const paid = data.subscriptions
    .map(({ group, paymentsAgo }, subscription) => ({ group, subscription, ago: paymentsAgo[0] }))
    .filter(({ group, ago }) => group !== referrer && ago > REFERRER_WAIT + REVOKED_AGO + DAY)
    .slice(0, PAID.length)
    .map(({ group, subscription, ago }, index) => ({
      referrer,
      referred: group,
      ago: data.groups[group].createdAgo,
      ...PAID[index],
      paid: { subscription, ago },
    }))
  const pending = data.groups
    .map((group, index) => ({ group, index }))
    .filter(({ index }) => index !== referrer)
    .sort((a, b) => a.group.createdAgo - b.group.createdAgo)
    .slice(0, PENDING)
    .reverse()
    .map(({ group, index }) => ({
      referrer,
      referred: index,
      ago: group.createdAgo,
      status: ReferralStatus.Pending,
      reason: null,
      paid: null,
    }))
  return [...paid, ...pending]
}

/**
 * Writes the referring group's link and its referrals, for the groups that were seeded, with the
 * credits of the rewarded and the revoked one: the friend's credit of the revoked one failed. The
 * revocation is on the trail of `operatorId`, when there is an operator.
 */
export async function writeReferrals(
  sql: postgres.Sql,
  data: Pick<FakeDemoData, "groups" | "subscriptions">,
  groupIds: readonly (string | null)[],
  subscriptions: readonly (SeededSubscription | null)[],
  operatorId: number | null,
  at: At,
): Promise<void> {
  const referrals = fakeReferrals(data)
    .filter((r) => groupIds[r.referrer] && groupIds[r.referred])
    .map((r) => ({ ...r, id: uuidV7() }))
  if (referrals.length === 0) return
  const referrer = groupIds[referrals[0].referrer]!
  const payer = data.subscriptions.findIndex((s) => s.group === referrals[0].referrer)
  await sql`
    INSERT INTO referral_links (group_id, code, created_at)
    VALUES (${referrer}, ${uuidV7()}, ${at(referrals[0].ago + 60)})
  `
  await sql`INSERT INTO referrals ${
    sql(referrals.map((r) => ({
      id: r.id,
      referrerGroupId: referrer,
      referredGroupId: groupIds[r.referred]!,
      status: r.status,
      statusReason: r.reason,
      createdAt: at(r.ago),
      firstPaidAt: r.paid && at(r.paid.ago),
      paidCustomerId: r.paid && subscriptions[r.paid.subscription]!.customerId,
    })))
  }`

  const pro = findPlan(PRO_PLAN_ID)!
  const credits = referrals.flatMap(({ id, status, paid }) => {
    if (!paid || status === ReferralStatus.Refused) return []
    const credit = (side: ReferralSide, subscription: number, startedAgo: number) => {
      const failed = status === ReferralStatus.Revoked && side === ReferralSide.Friend
      return {
        referralId: id,
        side,
        customerId: subscriptions[subscription]!.customerId,
        amount: periodCharge(pro, BillingPeriod.Monthly, data.subscriptions[subscription].seats)!,
        currency: pro.currency,
        startedAt: at(startedAgo),
        creditedAt: failed ? null : at(startedAgo),
        failedAt: failed ? at(startedAgo - DAY) : null,
      }
    }
    return [
      credit(ReferralSide.Friend, paid.subscription, paid.ago - HOUR),
      credit(ReferralSide.Referrer, payer, paid.ago - REFERRER_WAIT - HOUR),
    ]
  })
  if (credits.length > 0) await sql`INSERT INTO referral_credits ${sql(credits)}`

  const revoked = referrals.find((r) => r.status === ReferralStatus.Revoked)
  if (!revoked || operatorId === null) return
  const identifier = billingAuditIdentifier({
    groupId: referrer,
    objectId: revoked.id,
    note: revoked.reason!,
  })
  await insertAudits(sql, [
    audit(
      operatorId,
      BILLING_AUDIT_EVENTS.referralRevoked,
      at(REVOKED_AGO),
      identifier,
      OPERATOR_DESK,
    ),
  ])
}
