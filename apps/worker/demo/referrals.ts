/**
 * The demo's referrals: one paying group's link, and the youngest groups of other people as
 * signed up through it and still pending, so the admin app's billing page has some to list.
 *
 * @module
 */
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { BillingStatus, ReferralStatus } from "@domain/billing"
import type { FakeDemoData } from "./fake-data.ts"
import type { At } from "./history.ts"

/** How many groups the demo's referring group referred. */
const REFERRED = 2

/** A group, by its index in `groups`, referred by another; `ago` is when, in minutes. */
export interface FakeReferral {
  referrer: number
  referred: number
  ago: number
}

/**
 * The first paying group refers the youngest groups whose owners are other fake people, oldest
 * first, each dated when it was made. None without a paying group.
 */
export function fakeReferrals(
  data: Pick<FakeDemoData, "groups" | "subscriptions">,
): FakeReferral[] {
  const paying = data.subscriptions.find((s) => s.status === BillingStatus.Active)
  if (!paying) return []
  const referrer = paying.group
  const { owner } = data.groups[referrer]
  return data.groups
    .map((group, index) => ({ group, index }))
    .filter(({ group, index }) =>
      index !== referrer && group.owner !== owner && group.owner !== `you`
    )
    .sort((a, b) => a.group.createdAgo - b.group.createdAgo)
    .slice(0, REFERRED)
    .reverse()
    .map(({ group, index }) => ({ referrer, referred: index, ago: group.createdAgo }))
}

/** Writes the referring group's link and its pending referrals, for the groups that were seeded. */
export async function writeReferrals(
  sql: postgres.Sql,
  data: Pick<FakeDemoData, "groups" | "subscriptions">,
  groupIds: readonly (string | null)[],
  at: At,
): Promise<void> {
  const referrals = fakeReferrals(data).filter((r) => groupIds[r.referrer] && groupIds[r.referred])
  if (referrals.length === 0) return
  const referrer = groupIds[referrals[0].referrer]!
  await sql`
    INSERT INTO referral_links (group_id, code, created_at)
    VALUES (${referrer}, ${uuidV7()}, ${at(referrals[0].ago + 60)})
  `
  await sql`INSERT INTO referrals ${
    sql(referrals.map((r) => ({
      id: uuidV7(),
      referrerGroupId: referrer,
      referredGroupId: groupIds[r.referred]!,
      status: ReferralStatus.Pending,
      createdAt: at(r.ago),
    })))
  }`
}
