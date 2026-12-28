/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BILLING_AUDIT_EVENTS,
  billingAuditIdentifier,
  type ReferralAction,
  ReferralCreditState,
  ReferralSide,
  ReferralStatus,
} from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { UserRole } from "@domain/identity"
import {
  AdminBillingClaimOutcome,
  claimAdminBillingAction,
  isOwnerOrMember,
} from "@server/billing/admin-billing.ts"
import {
  type ActOnReferral,
  actOnReferral,
  ReferralActionOutcome,
} from "@server/billing/referral-actions.ts"
import { readAdminReferrals } from "@server/billing/referrals.ts"
import { operatorUser, runBlockedOnLock } from "./group-team.ts"
import {
  creditsOf,
  DAY_31,
  HOUR_LATER,
  referral,
  statusOf,
  withRewards,
} from "./referral-rewards-setup.ts"

/**
 * An operator refusing a pending referral and revoking a rewarded one, and what the worker does with
 * it afterwards. Against a real Postgres built from schema.sql.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const NOW = new Date(`2027-03-02T10:00:00.000Z`)

/** The write the route makes after it claimed the key. */
async function claimed(
  sql: postgres.Sql,
  write: Pick<ActOnReferral, `operatorId` | `groupId` | `referralId` | `action`>,
): Promise<ActOnReferral> {
  const request = {
    ...write,
    idempotencyKey: uuidV7(),
    minRole: UserRole.OPERATOR,
    now: NOW,
    ip: null,
    userAgent: null,
    reason: ` Same household `,
  }
  const claim = await claimAdminBillingAction(sql, {
    idempotencyKey: request.idempotencyKey,
    action: `${write.action}_referral`,
    groupId: write.groupId,
    operatorId: write.operatorId,
    minRole: request.minRole,
  })
  expect(claim.outcome).toBe(AdminBillingClaimOutcome.Claimed)
  return request
}

const auditsOf = (sql: postgres.Sql, operatorId: number) =>
  sql<{ eventType: number; identifier: string }[]>`
    SELECT event_type, identifier FROM auth_audits WHERE user_id = ${operatorId} ORDER BY id
  `

const setStatus = (sql: postgres.Sql, id: string, status: ReferralStatus) =>
  sql`UPDATE referrals SET status = ${status} WHERE id = ${id}`

Deno.test(`referral actions: an operator refuses and revokes`, async (t) => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const operatorId = await operatorUser(sql, UserRole.OPERATOR)

    await t.step(`a refused referral gets no credit from the worker, and is audited`, async () => {
      const row = await referral(sql, stripe, `refused`)
      const write = await claimed(sql, {
        operatorId,
        groupId: row.friend,
        referralId: row.id,
        action: `refuse`,
      })

      expect(await actOnReferral(sql, write)).toBe(ReferralActionOutcome.Done)
      await runAt(HOUR_LATER)
      await runAt(DAY_31)

      expect(await statusOf(sql, row.id)).toEqual([ReferralStatus.Refused, `Same household`])
      expect(await creditsOf(sql, row.id)).toEqual([])
      expect(stripe.sent).toEqual([])
      expect((await auditsOf(sql, operatorId)).at(-1)).toEqual({
        eventType: BILLING_AUDIT_EVENTS.referralRefused,
        identifier: billingAuditIdentifier({
          groupId: row.friend,
          objectId: row.id,
          note: `Same household`,
        }),
      })
    })

    await t.step(`refused after the friend's credit, the referrer gets none`, async () => {
      const row = await referral(sql, stripe, `half`)
      await runAt(HOUR_LATER)
      const write = await claimed(sql, {
        operatorId,
        groupId: row.referrer,
        referralId: row.id,
        action: `refuse`,
      })

      expect(await actOnReferral(sql, write)).toBe(ReferralActionOutcome.Done)
      await runAt(DAY_31)

      expect((await creditsOf(sql, row.id)).map((credit) => credit.side))
        .toEqual([ReferralSide.Friend])
      expect(await statusOf(sql, row.id)).toEqual([ReferralStatus.Refused, `Same household`])
    })

    await t.step(`a rewarded referral is revoked from either group, its credits kept`, async () => {
      for (const side of [`friend`, `referrer`] as const) {
        const row = await referral(sql, stripe, `revoked-${side}`)
        await runAt(HOUR_LATER)
        await runAt(DAY_31)
        const before = await creditsOf(sql, row.id)
        const calls = stripe.sent.length
        const write = await claimed(sql, {
          operatorId,
          groupId: row[side],
          referralId: row.id,
          action: `revoke`,
        })

        expect(await actOnReferral(sql, write)).toBe(ReferralActionOutcome.Done)

        expect(await statusOf(sql, row.id)).toEqual([ReferralStatus.Revoked, `Same household`])
        expect(before).toHaveLength(2)
        expect(await creditsOf(sql, row.id)).toEqual(before)
        expect(stripe.sent).toHaveLength(calls)
        expect((await auditsOf(sql, operatorId)).at(-1)?.eventType)
          .toBe(BILLING_AUDIT_EVENTS.referralRevoked)
      }
    })

    await t.step(`a referral with a group in the trash can still be refused`, async () => {
      const row = await referral(sql, stripe, `trash`)
      await sql`UPDATE groups SET deleted_at = now() WHERE id = ${row.friend}`
      const write = await claimed(sql, {
        operatorId,
        groupId: row.referrer,
        referralId: row.id,
        action: `refuse`,
      })

      expect(await actOnReferral(sql, write)).toBe(ReferralActionOutcome.Done)
    })
  })
})

Deno.test(`referral actions: a write that must not happen changes nothing`, async (t) => {
  await withRewards(async ({ sql, stripe }) => {
    /** Runs the write and expects `outcome`, the referral as it was and no audit row. */
    async function refused(write: ActOnReferral, outcome: ReferralActionOutcome) {
      const status = await statusOf(sql, write.referralId)
      const audits = (await auditsOf(sql, write.operatorId)).length
      expect(await actOnReferral(sql, write)).toBe(outcome)
      expect(await statusOf(sql, write.referralId)).toEqual(status)
      expect(await auditsOf(sql, write.operatorId)).toHaveLength(audits)
    }
    const operatorId = await operatorUser(sql, UserRole.OPERATOR)

    for (
      const [action, from] of [
        [`refuse`, ReferralStatus.Rewarded],
        [`refuse`, ReferralStatus.Refused],
        [`refuse`, ReferralStatus.Revoked],
        [`revoke`, ReferralStatus.Pending],
        [`revoke`, ReferralStatus.Refused],
        [`revoke`, ReferralStatus.Revoked],
      ] as [ReferralAction, ReferralStatus][]
    ) {
      await t.step(`${action} finds a ${ReferralStatus[from]} referral changed`, async () => {
        const row = await referral(sql, stripe, `${action}-${from}`)
        await setStatus(sql, row.id, from)
        await refused(
          await claimed(sql, { operatorId, groupId: row.friend, referralId: row.id, action }),
          ReferralActionOutcome.Changed,
        )
      })
    }

    await t.step(`a referral of two other groups is not found`, async () => {
      const row = await referral(sql, stripe, `theirs`)
      const other = await referral(sql, stripe, `other`)
      await refused(
        await claimed(sql, {
          operatorId,
          groupId: other.friend,
          referralId: row.id,
          action: `refuse`,
        }),
        ReferralActionOutcome.NotFound,
      )
    })

    for (const shown of [`friend`, `referrer`] as const) {
      for (const joined of [`friend`, `referrer`] as const) {
        await t.step(
          `an operator who joined the ${joined}'s group after the claim on the ${shown}'s page is refused`,
          async () => {
            const insider = await operatorUser(sql, UserRole.OPERATOR)
            const row = await referral(sql, stripe, `join-${shown}-${joined}`)
            const write = await claimed(sql, {
              operatorId: insider,
              groupId: row[shown],
              referralId: row.id,
              action: `refuse`,
            })
            await sql`
            INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
            VALUES (${row[joined]}, ${insider}, ${GroupRole.VIEWER}, ${insider})
          `
            await refused(write, ReferralActionOutcome.Member)
          },
        )
      }
    }

    await t.step(`the owner of the other group is refused`, async () => {
      const row = await referral(sql, stripe, `owner`)
      const [{ ownerId }] = await sql<{ ownerId: number }[]>`
        SELECT users.id AS owner_id FROM users ORDER BY users.id DESC LIMIT 1
      `
      expect(await isOwnerOrMember(sql, row.referrer, ownerId)).toBe(true)
      await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${ownerId}`
      await refused(
        await claimed(sql, {
          operatorId: ownerId,
          groupId: row.friend,
          referralId: row.id,
          action: `refuse`,
        }),
        ReferralActionOutcome.Member,
      )
    })

    for (
      const [name, change] of [
        [
          `demoted`,
          (id: number) => sql`UPDATE users SET role = ${UserRole.VIEWER} WHERE id = ${id}`,
        ],
        [`blocked`, (id: number) => sql`UPDATE users SET blocked_at = now() WHERE id = ${id}`],
      ] as const
    ) {
      await t.step(`an operator ${name} after the claim is refused`, async () => {
        const former = await operatorUser(sql, UserRole.OPERATOR)
        const row = await referral(sql, stripe, name)
        const write = await claimed(sql, {
          operatorId: former,
          groupId: row.friend,
          referralId: row.id,
          action: `refuse`,
        })
        await change(former)
        await refused(write, ReferralActionOutcome.NotAllowed)
      })
    }

    await t.step(
      `the same key answers a retry as done, and another referral as reused`,
      async () => {
        const row = await referral(sql, stripe, `key`)
        const write = await claimed(sql, {
          operatorId,
          groupId: row.friend,
          referralId: row.id,
          action: `refuse`,
        })
        const other = await referral(sql, stripe, `key-other`)
        await sql`UPDATE referrals SET referrer_group_id = ${row.friend} WHERE id = ${other.id}`

        expect(await actOnReferral(sql, write)).toBe(ReferralActionOutcome.Done)
        await refused(write, ReferralActionOutcome.AlreadyDone)
        await refused({ ...write, referralId: other.id }, ReferralActionOutcome.KeyReused)
        expect(await statusOf(sql, other.id)).toEqual([ReferralStatus.Pending, null])
      },
    )
  })
})

Deno.test(`referral actions: two at once settle the referral once`, async (t) => {
  await withRewards(async ({ sql, stripe, runAt }) => {
    const operatorId = await operatorUser(sql, UserRole.OPERATOR)

    await t.step(`of two refusals waiting for the group, the second finds it changed`, async () => {
      const row = await referral(sql, stripe, `twice`)
      const write = {
        operatorId,
        groupId: row.friend,
        referralId: row.id,
        action: `refuse`,
      } as const
      const [first, second] = [await claimed(sql, write), await claimed(sql, write)]

      const settled = await runBlockedOnLock(sql, row.friend, [
        () => actOnReferral(sql, first),
        () => actOnReferral(sql, second),
      ])

      expect(settled).toEqual([
        { status: `fulfilled`, value: ReferralActionOutcome.Done },
        { status: `fulfilled`, value: ReferralActionOutcome.Changed },
      ])
      expect(await auditsOf(sql, operatorId)).toHaveLength(1)
    })

    await t.step(`a worker waiting behind a refusal starts no credit`, async () => {
      const row = await referral(sql, stripe, `worker`)
      const write = await claimed(sql, {
        operatorId,
        groupId: row.friend,
        referralId: row.id,
        action: `refuse`,
      })

      const settled = await runBlockedOnLock<ReferralActionOutcome | void>(sql, row.friend, [
        () => actOnReferral(sql, write),
        () => runAt(HOUR_LATER),
      ])

      expect(settled).toEqual([
        { status: `fulfilled`, value: ReferralActionOutcome.Done },
        { status: `fulfilled`, value: undefined },
      ])
      expect(await creditsOf(sql, row.id)).toEqual([])
      expect(stripe.sent).toEqual([])
    })
  })
})

Deno.test(`referral actions: the admin page reads each referral's reason and credits`, async () => {
  await withRewards(async ({ sql, stripe }) => {
    const row = await referral(sql, stripe, `read`)
    await sql`UPDATE referrals SET status = ${ReferralStatus.Refused}, status_reason = 'same_card'`
    await sql`
      INSERT INTO referral_credits (referral_id, side, customer_id, amount, currency, started_at,
        credited_at, failed_at)
      VALUES (${row.id}, ${ReferralSide.Referrer}, 'cus_referrer', 1200, 'EUR', ${NOW}, NULL, ${NOW}),
        (${row.id}, ${ReferralSide.Friend}, 'cus_friend', 900, 'EUR', ${NOW}, NULL, NULL)
    `
    const friend = { side: ReferralSide.Friend, amount: 900, currency: `EUR` }
    const failed = {
      side: ReferralSide.Referrer,
      amount: 1200,
      currency: `EUR`,
      state: ReferralCreditState.Failed,
      customerId: `cus_referrer`,
    }

    const { referredBy, referrals } = await readAdminReferrals(sql, row.friend)

    expect(referrals).toEqual([])
    expect([referredBy?.id, referredBy?.groupId, referredBy?.reason])
      .toEqual([row.id, row.referrer, `same_card`])
    expect(referredBy?.credits).toEqual([{ ...friend, state: ReferralCreditState.Sent }, failed])

    await sql`UPDATE referral_credits SET credited_at = ${NOW} WHERE side = ${ReferralSide.Friend}`
    expect((await readAdminReferrals(sql, row.referrer)).referrals[0].credits)
      .toEqual([{ ...friend, state: ReferralCreditState.Granted }, failed])
  })
})
