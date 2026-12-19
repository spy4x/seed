/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import type postgres from "postgres"
import { type BillingProvider, SubscriptionStatus } from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  ADMIN_BILLING_NO_FILTER,
  BILLING_AUDIT_EVENTS,
  BillingStatus,
  PRO_PLAN_ID,
} from "@domain/billing"
import { UserRole } from "@domain/identity"
import { listAdminBillingCustomers, readAdminBillingRecord } from "@server/billing/admin-billing.ts"
import { handOverBilling } from "@server/billing/handover.ts"
import {
  createAdminBillingRoutes,
  createAdminBillingStore,
} from "../../apps/api/routes/admin/billing.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import type { AppAuthState } from "../../apps/api/services/sign-in.ts"
import { operatorUser, team, withSchema } from "./group-team.ts"

/**
 * The operator area's billing module on a group whose subscription was handed over by a transfer
 * of ownership (#1791): the record marks it, and the operator cannot restart the previous owner's
 * subscription. Against a real Postgres built from schema.sql.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const NOW = new Date(`2026-10-17T12:00:00.000Z`)

/** The module's routes over `sql`, acting as an operator, with every Stripe undo recorded. */
async function undoApp(sql: postgres.Sql) {
  const operator = await operatorUser(sql, UserRole.OPERATOR)
  const undos: string[] = []
  const provider = {
    setCancelAtPeriodEnd: (request: { subscriptionId: string }) => {
      undos.push(request.subscriptionId)
      return Promise.resolve({
        ok: true,
        value: {
          id: request.subscriptionId,
          customerId: `cus_new`,
          status: SubscriptionStatus.Active,
          planId: PRO_PLAN_ID,
          priceId: `price_pro`,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          trialEnd: null,
          quantity: 1,
          reference: null,
        },
      })
    },
  } as unknown as Required<BillingProvider>
  const app = new Hono<APIContext>()
  app.use(async (c, next) => {
    c.set(`auth`, { user: { id: operator, role: UserRole.OPERATOR } } as unknown as AppAuthState)
    await next()
  })
  app.route(
    `/`,
    createAdminBillingRoutes({
      limit: async (_c, next) => await next(),
      store: createAdminBillingStore(sql),
      billing: { provider, graceDays: 7, dashboardUrl: null, pricingUrl: null },
      now: () => NOW,
    }),
  )
  const undo = (groupId: string) =>
    app.request(`http://admin.local/billing/${groupId}/undo-cancel`, {
      method: `POST`,
      headers: { "content-type": `application/json` },
      body: JSON.stringify({ idempotencyKey: uuidV7() }),
    })
  return { undo, undos }
}

async function undoAudits(sql: postgres.Sql): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM auth_audits
    WHERE event_type = ${BILLING_AUDIT_EVENTS.cancellationUndone}
  `
  return row.count
}

Deno.test(`admin billing: a subscription handed over by a transfer is marked so, and its cancellation is not undone`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    await sql`
      INSERT INTO subscriptions (
        group_id, provider_subscription_id, provider_customer_id, plan_id, status,
        cancel_at_period_end, provider_event_at, provider_event_rank
      ) VALUES (
        ${groupId}, 'sub_old', 'cus_old', ${PRO_PLAN_ID}, ${BillingStatus.Active}, true, ${NOW}, 2
      )
    `
    await sql.begin((tx) => handOverBilling(tx, groupId))
    const { undo, undos } = await undoApp(sql)

    expect((await readAdminBillingRecord(sql, groupId))?.customer.handedOver).toBe(true)
    const all = { ...ADMIN_BILLING_NO_FILTER, status: `all` as const }
    const listed = await listAdminBillingCustomers(sql, all, 25)
    expect(listed.customers.map((row) => [row.groupId, row.handedOver])).toEqual([[groupId, true]])

    const refused = await undo(groupId)
    expect(refused.status).toBe(409)
    expect(await refused.text()).toContain(`previous owner`)
    expect(undos).toEqual([])
    expect(await undoAudits(sql)).toBe(0)

    // The new owner's checkout: the webhook replaces the row with their subscription and customer.
    await sql`
      UPDATE subscriptions
      SET provider_subscription_id = 'sub_new', provider_customer_id = 'cus_new'
      WHERE group_id = ${groupId}
    `
    expect((await readAdminBillingRecord(sql, groupId))?.customer.handedOver).toBe(false)
    expect((await undo(groupId)).status).toBe(200)
    expect(undos).toEqual([`sub_new`])
    expect(await undoAudits(sql)).toBe(1)
  })
})

Deno.test(`admin billing: a subscription with no customer of its own is handed over through the group's customer`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    await sql`
      INSERT INTO billing_customers (group_id, provider_customer_id) VALUES (${groupId}, 'cus_group')
    `
    await sql`
      INSERT INTO subscriptions (
        group_id, provider_subscription_id, plan_id, status, cancel_at_period_end,
        provider_event_at, provider_event_rank
      ) VALUES (${groupId}, 'sub_old', ${PRO_PLAN_ID}, ${BillingStatus.Active}, true, ${NOW}, 2)
    `
    expect((await readAdminBillingRecord(sql, groupId))?.customer.handedOver).toBe(false)

    await sql.begin((tx) => handOverBilling(tx, groupId))

    expect((await readAdminBillingRecord(sql, groupId))?.customer.handedOver).toBe(true)
  })
})

// https://github.com/spy4x/seed/issues/1899
Deno.test(`admin billing: a handed-over subscription names the previous owner, and null once that account is deleted`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, admin } = await team(sql)
    await sql`UPDATE users SET first_name = 'Grace', last_name = 'Hopper' WHERE id = ${owner}`
    await sql`
      INSERT INTO auth_keys (user_id, method, subject, email)
      VALUES (${owner}, 'email', 'grace@old.test', 'grace@old.test')
    `
    await sql`
      INSERT INTO subscriptions (
        group_id, provider_subscription_id, provider_customer_id, plan_id, status,
        cancel_at_period_end, provider_event_at, provider_event_rank
      ) VALUES (
        ${groupId}, 'sub_old', 'cus_old', ${PRO_PLAN_ID}, ${BillingStatus.Active}, true, ${NOW}, 2
      )
    `
    await sql.begin((tx) => handOverBilling(tx, groupId))
    await sql`UPDATE groups SET owner_user_id = ${admin} WHERE owner_user_id = ${owner}`

    const previous = { id: owner, name: `Grace Hopper`, email: `grace@old.test` }
    expect((await readAdminBillingRecord(sql, groupId))?.customer.previousOwner).toEqual(previous)
    const all = { ...ADMIN_BILLING_NO_FILTER, status: `all` as const }
    const listed = await listAdminBillingCustomers(sql, all, 25)
    expect(listed.customers.map((row) => row.previousOwner)).toEqual([previous])
    expect(listed.total).toBe(1)

    await sql`DELETE FROM outbox_events WHERE actor_user_id = ${owner}`
    await sql`DELETE FROM auth_users WHERE id = ${owner}`
    const deleted = (await readAdminBillingRecord(sql, groupId))?.customer
    expect([deleted?.handedOver, deleted?.previousOwner]).toEqual([true, null])
  })
})
