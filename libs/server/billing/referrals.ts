/**
 * Referrals over Postgres: a group's referral link (`referral_links`), the pending referral a
 * sign-up through it records (`referrals`), and the admin app's read of both. Whether referrals are
 * on is the caller's check (`BILLING_REFERRALS` with billing on); nothing here reads a setting.
 *
 * @module
 */

import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  type AdminReferral,
  type AdminReferrals,
  ReferralCreditState,
  type ReferralSide,
  ReferralStatus,
} from "@domain/billing"

/**
 * The group's referral code, made on the first call. The insert does nothing when the group has
 * one, so two first calls at once both answer the code that won.
 */
export async function referralCodeOf(sql: postgres.Sql, groupId: string): Promise<string> {
  await sql`
    INSERT INTO referral_links (group_id, code, created_at)
    VALUES (${groupId}, ${uuidV7()}, now())
    ON CONFLICT (group_id) DO NOTHING
  `
  const [row] = await sql<{ code: string }[]>`
    SELECT code FROM referral_links WHERE group_id = ${groupId}
  `
  return row.code
}

/**
 * Records that the new account's first group was referred by the group whose link carries `code`,
 * as a pending referral, inside the sign-up's transaction. An unknown code, a deleted referring
 * group or a group already referred writes nothing, and the sign-up goes on as without a code.
 */
export async function recordReferral(
  sql: postgres.Sql | postgres.TransactionSql,
  code: string,
  referredGroupId: string,
): Promise<void> {
  await sql`
    INSERT INTO referrals (id, referrer_group_id, referred_group_id, status, created_at)
    SELECT ${uuidV7()}, link.group_id, ${referredGroupId}, ${ReferralStatus.Pending}, now()
    FROM referral_links link
    JOIN groups referrer ON referrer.id = link.group_id AND referrer.deleted_at IS NULL
    WHERE link.code = ${code} AND link.group_id <> ${referredGroupId}
    ON CONFLICT (referred_group_id) DO NOTHING
  `
}

/**
 * Which group referred this one, and the groups it referred, oldest first, each with its reason and
 * the credits it started.
 */
export async function readAdminReferrals(
  sql: postgres.Sql,
  groupId: string,
): Promise<AdminReferrals> {
  const rows = await sql<
    (Omit<AdminReferral, "createdAt" | "credits"> & { createdAt: Date; referred: boolean })[]
  >`
    SELECT referrals.id, other.id AS group_id, other.name, referrals.status,
      referrals.status_reason AS reason, referrals.created_at,
      referrals.referred_group_id = other.id AS referred
    FROM referrals JOIN groups other
      ON other.id IN (referrals.referrer_group_id, referrals.referred_group_id)
        AND other.id <> ${groupId}
    WHERE ${groupId} IN (referrals.referrer_group_id, referrals.referred_group_id)
    ORDER BY referrals.created_at, referrals.id
  `
  const credits = await sql<
    {
      referralId: string
      side: ReferralSide
      amount: string
      currency: string
      customerId: string
      creditedAt: Date | null
      failedAt: Date | null
    }[]
  >`
    SELECT referral_id, side, amount, currency, customer_id, credited_at, failed_at
    FROM referral_credits WHERE referral_id = ANY(${rows.map((row) => row.id)}::uuid[])
    ORDER BY side
  `
  const views = rows.map(({ referred, createdAt, ...row }) => ({
    referred,
    referral: {
      ...row,
      createdAt: createdAt.toISOString(),
      credits: credits.filter((credit) => credit.referralId === row.id).map((credit) => {
        const { side, currency } = credit
        const amount = Number(credit.amount)
        if (credit.creditedAt) return { side, amount, currency, state: ReferralCreditState.Granted }
        if (!credit.failedAt) return { side, amount, currency, state: ReferralCreditState.Sent }
        const { customerId } = credit
        return { side, amount, currency, state: ReferralCreditState.Failed, customerId }
      }),
    },
  }))
  return {
    referredBy: views.find((view) => !view.referred)?.referral ?? null,
    referrals: views.filter((view) => view.referred).map((view) => view.referral),
  }
}
