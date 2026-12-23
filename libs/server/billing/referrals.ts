/**
 * Referrals over Postgres: a group's referral link (`referral_links`), the pending referral a
 * sign-up through it records (`referrals`), and the admin app's read of both. Whether referrals are
 * on is the caller's check (`BILLING_REFERRALS` with billing on); nothing here reads a setting.
 *
 * @module
 */

import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { type AdminReferrals, ReferralStatus } from "@domain/billing"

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

/** Which group referred this one, and the groups it referred, oldest first. */
export async function readAdminReferrals(
  sql: postgres.Sql,
  groupId: string,
): Promise<AdminReferrals> {
  const [referredBy] = await sql<
    { groupId: string; name: string; status: ReferralStatus; createdAt: Date }[]
  >`
    SELECT referrer.id AS group_id, referrer.name, referrals.status, referrals.created_at
    FROM referrals JOIN groups referrer ON referrer.id = referrals.referrer_group_id
    WHERE referrals.referred_group_id = ${groupId}
  `
  const referrals = await sql<
    { groupId: string; name: string; status: ReferralStatus; createdAt: Date }[]
  >`
    SELECT referred.id AS group_id, referred.name, referrals.status, referrals.created_at
    FROM referrals JOIN groups referred ON referred.id = referrals.referred_group_id
    WHERE referrals.referrer_group_id = ${groupId}
    ORDER BY referrals.created_at, referrals.id
  `
  return {
    referredBy: referredBy
      ? { ...referredBy, createdAt: referredBy.createdAt.toISOString() }
      : null,
    referrals: referrals.map((row) => ({
      groupId: row.groupId,
      name: row.name,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
    })),
  }
}
