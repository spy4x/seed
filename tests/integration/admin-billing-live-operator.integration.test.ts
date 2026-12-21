/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import type postgres from "postgres"
import type { BillingProvider } from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BILLING_AUDIT_EVENTS,
  billingAuditIdentifier,
  BillingStatus,
  PRO_PLAN_ID,
} from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { UserRole } from "@domain/identity"
import {
  AdminBillingClaimOutcome,
  auditAdminBillingAction,
  claimAdminBillingAction,
} from "@server/billing/admin-billing.ts"
import {
  BillingGiftOutcome,
  endBillingGift,
  giveBillingGift,
} from "@server/billing/billing-gifts.ts"
import {
  ADMIN_BILLING_ACCESS_CHANGED,
  createAdminBillingRoutes,
  createAdminBillingStore,
} from "../../apps/api/routes/admin/billing.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import type { AppAuthState } from "../../apps/api/services/sign-in.ts"
import { operatorUser, planStamps, team, withSchema } from "./group-team.ts"

/**
 * An operator's access that changed after the route read their session (#1859): the claim and the
 * gift writes re-read the operator's role, block, deletion and membership of the group in their own
 * transaction, and refuse without writing a claim, a gift, an audit row or a plan change. Against a
 * real Postgres built from schema.sql.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const NOW = new Date(`2026-10-17T12:00:00.000Z`)

interface Actors {
  groupId: string
  owner: number
  operator: number
  minRole: UserRole
}

/** Each change to the operator after their session was read: it answers who acts, and the outcome. */
const CHANGES: [
  string,
  (sql: postgres.Sql, actors: Actors) => Promise<number>,
  `not` | `member`,
][] = [
  [`demoted below the action's role`, async (sql, { operator, minRole }) => {
    await sql`UPDATE users SET role = ${minRole - 1} WHERE id = ${operator}`
    return operator
  }, `not`],
  [`blocked`, async (sql, { operator }) => {
    await sql`UPDATE users SET blocked_at = now() WHERE id = ${operator}`
    return operator
  }, `not`],
  [`deleted`, async (sql, { operator }) => {
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${operator}`
    return operator
  }, `not`],
  [`added to the group`, async (sql, { groupId, owner, operator }) => {
    await sql`
        INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
        VALUES (${groupId}, ${operator}, ${GroupRole.VIEWER}, ${owner})
      `
    return operator
  }, `member`],
]

/** A team and a supervisor outside it. */
async function actors(sql: postgres.Sql, minRole: UserRole): Promise<Actors> {
  const { groupId, owner } = await team(sql)
  return { groupId, owner, operator: await operatorUser(sql, UserRole.SUPERVISOR), minRole }
}

async function count(sql: postgres.Sql, table: `admin_billing_actions` | `billing_gifts`) {
  const [row] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM ${sql(table)}`
  return row.count
}

async function audits(sql: postgres.Sql) {
  const [row] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM auth_audits`
  return row.count
}

const refund = (groupId: string, operatorId: number) => ({
  idempotencyKey: uuidV7(),
  action: `refund`,
  groupId,
  operatorId,
  minRole: UserRole.SUPERVISOR,
})

Deno.test(`admin billing live operator: the claim re-reads the operator`, async (t) => {
  await withSchema(async (sql) => {
    await t.step(`an operator at exactly the action's role claims the key`, async () => {
      const { groupId, operator } = await actors(sql, UserRole.SUPERVISOR)

      const claim = await claimAdminBillingAction(sql, refund(groupId, operator))

      expect(claim.outcome).toBe(AdminBillingClaimOutcome.Claimed)
    })

    for (const [name, change, refusal] of CHANGES) {
      await t.step(`an operator ${name} is refused and no claim is written`, async () => {
        const before = await count(sql, `admin_billing_actions`)
        const people = await actors(sql, UserRole.SUPERVISOR)
        const actor = await change(sql, people)

        const claim = await claimAdminBillingAction(sql, refund(people.groupId, actor))

        expect(claim).toEqual({
          outcome: refusal === `member`
            ? AdminBillingClaimOutcome.Member
            : AdminBillingClaimOutcome.NotAllowed,
          until: null,
          token: null,
        })
        expect(await count(sql, `admin_billing_actions`)).toBe(before)
      })
    }

    await t.step(`the group's owner, though a supervisor, is refused as a member`, async () => {
      const { groupId, owner } = await actors(sql, UserRole.SUPERVISOR)
      await sql`UPDATE users SET role = ${UserRole.SUPERVISOR} WHERE id = ${owner}`

      const claim = await claimAdminBillingAction(sql, refund(groupId, owner))

      expect(claim.outcome).toBe(AdminBillingClaimOutcome.Member)
    })

    await t.step(`a retry of an audited key by an operator since demoted is refused`, async () => {
      const { groupId, operator } = await actors(sql, UserRole.SUPERVISOR)
      const asked = refund(groupId, operator)
      const first = await claimAdminBillingAction(sql, asked)
      await auditAdminBillingAction(sql, asked.idempotencyKey, {
        operatorId: operator,
        eventType: BILLING_AUDIT_EVENTS.paymentRefunded,
        identifier: billingAuditIdentifier({ groupId, objectId: `pi_1`, note: `` }),
        ip: null,
        userAgent: null,
      })
      const stored = () =>
        sql`SELECT * FROM admin_billing_actions WHERE idempotency_key = ${asked.idempotencyKey}`
      const before = await stored()
      await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${operator}`

      const retry = await claimAdminBillingAction(sql, asked)

      expect(first.outcome).toBe(AdminBillingClaimOutcome.Claimed)
      expect(retry.outcome).toBe(AdminBillingClaimOutcome.NotAllowed)
      expect(await stored()).toEqual(before)
    })

    await t.step(`a claim waits for a demotion in progress, then is refused`, async () => {
      const { groupId, operator } = await actors(sql, UserRole.SUPERVISOR)
      const before = await count(sql, `admin_billing_actions`)
      let claiming: Promise<{ outcome: AdminBillingClaimOutcome }> | undefined
      await sql.begin(async (tx) => {
        await tx`SELECT 1 FROM users WHERE id = ${operator} FOR UPDATE`
        await tx`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${operator}`
        claiming = claimAdminBillingAction(sql, refund(groupId, operator))
        // Commits only once the claim waits for the operator's row: it must then read the demotion.
        for (let attempt = 0;; attempt++) {
          const [row] = await sql<{ waiting: number }[]>`
            SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query LIKE '%FROM users%FOR SHARE%'
          `
          if (row.waiting === 1) break
          if (attempt === 200) throw new Error(`the claim never waited for the operator's row`)
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
      })

      expect((await claiming!).outcome).toBe(AdminBillingClaimOutcome.NotAllowed)
      expect(await count(sql, `admin_billing_actions`)).toBe(before)
    })
  })
})

Deno.test(`admin billing live operator: the route refuses an operator demoted since their session was read, before Stripe`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    const operator = await operatorUser(sql, UserRole.OPERATOR)
    await sql`
      INSERT INTO subscriptions (
        group_id, provider_subscription_id, plan_id, status, cancel_at_period_end,
        provider_event_at, provider_event_rank
      ) VALUES (${groupId}, 'sub_1', ${PRO_PLAN_ID}, ${BillingStatus.Active}, true, ${NOW}, 2)
    `
    const app = new Hono<APIContext>()
    app.use(async (c, next) => {
      c.set(`auth`, { user: { id: operator, role: UserRole.OPERATOR } } as unknown as AppAuthState)
      await next()
    })
    // A provider with no methods: a call to Stripe would throw and answer 500.
    const provider = {} as Required<BillingProvider>
    app.route(
      `/`,
      createAdminBillingRoutes({
        limit: async (_c, next) => await next(),
        store: createAdminBillingStore(sql),
        billing: { provider, graceDays: 7, dashboardUrl: null, pricingUrl: null },
        now: () => NOW,
      }),
    )
    await sql`UPDATE users SET role = ${UserRole.VIEWER} WHERE id = ${operator}`

    const response = await app.request(`http://admin.local/billing/${groupId}/undo-cancel`, {
      method: `POST`,
      headers: { "content-type": `application/json` },
      body: JSON.stringify({ idempotencyKey: uuidV7() }),
    })

    expect(response.status).toBe(403)
    expect(await response.text()).toContain(ADMIN_BILLING_ACCESS_CHANGED)
    expect(await count(sql, `admin_billing_actions`)).toBe(0)
    expect(await audits(sql)).toBe(0)
  })
})

/** The request a gift write gets after its claim, as the route makes it. */
async function claimed(sql: postgres.Sql, action: `gift` | `end_gift`, people: Actors) {
  const request = {
    idempotencyKey: uuidV7(),
    groupId: people.groupId,
    operatorId: people.operator,
    minRole: people.minRole,
  }
  const claim = await claimAdminBillingAction(sql, { ...request, action })
  expect(claim.outcome).toBe(AdminBillingClaimOutcome.Claimed)
  return { ...request, now: NOW, ip: null, userAgent: null }
}

const giftOf = (refusal: `not` | `member`) =>
  refusal === `member` ? BillingGiftOutcome.Member : BillingGiftOutcome.NotAllowed

Deno.test(`admin billing live operator: the gift writes re-read the operator`, async (t) => {
  await withSchema(async (sql) => {
    for (const [name, change, refusal] of CHANGES) {
      await t.step(`a gift by an operator ${name} after the claim writes nothing`, async () => {
        const people = await actors(sql, UserRole.SUPERVISOR)
        const request = await claimed(sql, `gift`, people)
        const [gifts, rows, stamps] = [
          await count(sql, `billing_gifts`),
          await audits(sql),
          await planStamps(sql, people.groupId),
        ]
        await change(sql, people)

        const outcome = await giveBillingGift(sql, {
          ...request,
          planId: PRO_PLAN_ID,
          reason: `a partner`,
          endsAt: null,
        })

        expect(outcome).toBe(giftOf(refusal))
        expect(await count(sql, `billing_gifts`)).toBe(gifts)
        expect(await audits(sql)).toBe(rows)
        expect(await planStamps(sql, people.groupId)).toEqual(stamps)
      })

      await t.step(`ending a gift by an operator ${name} after the claim keeps it`, async () => {
        const people = await actors(sql, UserRole.OPERATOR)
        const given = await giveBillingGift(sql, {
          ...await claimed(sql, `gift`, people),
          planId: PRO_PLAN_ID,
          reason: `a partner`,
          endsAt: null,
        })
        const request = await claimed(sql, `end_gift`, people)
        const [rows, stamps] = [await audits(sql), await planStamps(sql, people.groupId)]
        await change(sql, people)

        const outcome = await endBillingGift(sql, { ...request, note: `` })

        expect(given).toBe(BillingGiftOutcome.Done)
        expect(outcome).toBe(giftOf(refusal))
        expect(
          await sql`
            SELECT 1 FROM billing_gifts WHERE group_id = ${people.groupId} AND ended_at IS NULL
          `,
        ).toHaveLength(1)
        expect(await audits(sql)).toBe(rows)
        expect(await planStamps(sql, people.groupId)).toEqual(stamps)
      })
    }
  })
})
