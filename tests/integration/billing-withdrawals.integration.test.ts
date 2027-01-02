/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import { BillingEventType } from "@spy4x/billing"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import type { BillingProvider } from "@spy4x/billing"
import { BillingGetQuery, BillingWithdrawCommand } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { UserRole } from "@domain/identity"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { readWithdrawalsOf } from "@server/billing/withdrawals.ts"
import { WITHDRAWAL_ALERT_JOB } from "@server/billing/withdrawal-alerts.ts"
import {
  WITHDRAWAL_RECEIPT_MAIL_JOB,
  withdrawalReceiptMailJob,
} from "@server/jobs/withdrawal-receipt-mail.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { createSessionGate } from "../../apps/api/cqrs/session-gate.ts"
import {
  createBillingGetHandler,
  createBillingWithdrawHandler,
} from "../../apps/api/features/billing/handlers.ts"
import { createBillingRoute } from "../../apps/api/routes/billing.ts"
import { createAdminRoute } from "../../apps/api/routes/admin/+routes.ts"
import {
  createAdminBillingRoutes,
  createAdminBillingStore,
} from "../../apps/api/routes/admin/billing.ts"
import { buildAuthData } from "../../apps/api/_testing/fake-auth.ts"
import {
  API_URL,
  mountRoute,
  sameOriginHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../../apps/api/_testing/mutation-requests.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { Hono } from "hono"
import { wipeDatabase } from "../../apps/worker/demo/wipe.ts"
import { TEST_PLANS } from "../../libs/domain/billing/test-plans.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"
import { capturingLogger } from "./job-logs.ts"

const NOW = new Date("2027-01-15T12:00:00.000Z")
const DAYS_AGO = (days: number) => new Date(NOW.getTime() - days * ONE_DAY_IN_MILLISECONDS)

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `withdrawals_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

async function insertUser(sql: postgres.Sql): Promise<number> {
  return (await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id) SELECT id FROM auth_user RETURNING id
  `)[0].id
}

async function seedGroup(sql: postgres.Sql): Promise<{ ownerId: number; groupId: string }> {
  const ownerId = await insertUser(sql)
  const groupId = uuidV7()
  await new PostgresGroupRepository(sql).create({ id: groupId, name: "Family" }, ownerId)
  return { ownerId, groupId }
}

const jobsOf = (sql: postgres.Sql, kind: string) =>
  sql<{ aggregateId: string; processed: boolean }[]>`
    SELECT aggregate_id, processed_at IS NOT NULL AS processed
    FROM outbox_events
    WHERE event_kind = ${kind}
    ORDER BY id
  `

Deno.test("subscriptionPaidAtOf prefers earliest positive invoice over active_since and falls back", async () => {
  await withSchema(async (sql) => {
    const { groupId } = await seedGroup(sql)
    const billing = new PostgresBillingRepository(sql)
    const activeSince = DAYS_AGO(3)
    const firstPaid = DAYS_AGO(10)
    await sql`
      INSERT INTO subscriptions (
        group_id, provider_subscription_id, plan_id, status, ever_active, active_since,
        provider_event_at, provider_event_rank
      ) VALUES (
        ${groupId}, 'sub_1', 'pro', 2, true, ${activeSince}, ${activeSince}, 2
      )
    `
    expect(await billing.subscriptionPaidAtOf(groupId)).toEqual(activeSince)

    await sql`INSERT INTO billing_events (id, event_type) VALUES ('evt_0', ${BillingEventType.PaymentSucceeded})`
    await sql`
      INSERT INTO billing_invoices (
        invoice_id, event_id, occurred_at, subscription_id, amount, currency, decimals
      ) VALUES ('in_0', 'evt_0', ${DAYS_AGO(20)}, 'sub_1', 0, 'EUR', 2)
    `
    expect(await billing.subscriptionPaidAtOf(groupId)).toEqual(activeSince)

    await sql`INSERT INTO billing_events (id, event_type) VALUES ('evt_1', ${BillingEventType.PaymentSucceeded})`
    await sql`
      INSERT INTO billing_invoices (
        invoice_id, event_id, occurred_at, subscription_id, amount, currency, decimals
      ) VALUES ('in_1', 'evt_1', ${firstPaid}, 'sub_1', 900, 'EUR', 2)
    `
    expect(await billing.subscriptionPaidAtOf(groupId)).toEqual(firstPaid)
  })
})

Deno.test("recordWithdrawal is atomic, concurrent-safe, delivers receipt and alert, and survives user deletion", async () => {
  await withSchema(async (sql) => {
    const { ownerId, groupId } = await seedGroup(sql)
    const submitterId = (await sql<{ id: number }[]>`
      WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
      INSERT INTO users (id) SELECT id FROM auth_user RETURNING id
    `)[0].id
    const billing = new PostgresBillingRepository(sql)
    const input = {
      groupId,
      userId: submitterId,
      contractKind: "subscription" as const,
      contractId: "sub_1",
      contractLabel: "Pro",
      buyerName: "Ada Lovelace",
      buyerEmail: "ada@example.com",
      submittedAt: NOW,
    }

    await sql`ALTER TABLE outbox_events ADD CONSTRAINT reject_outbox CHECK (false) NOT VALID`
    await expect(billing.recordWithdrawal({ ...input, id: uuidV7() })).rejects.toThrow()
    expect(await readWithdrawalsOf(sql, groupId)).toEqual([])
    await sql`ALTER TABLE outbox_events DROP CONSTRAINT reject_outbox`

    const results = await Promise.all(
      Array.from({ length: 4 }, () => billing.recordWithdrawal({ ...input, id: uuidV7() })),
    )
    const first = results[0]!
    expect(first).not.toBeNull()
    for (const item of results) expect(item).toEqual(first)
    expect(first.statement).toContain("Ada Lovelace")
    expect(first.statement).toContain("Pro")
    expect(first.statement).toContain("sub_1")
    expect(first.statement).toContain("Family")

    expect(await jobsOf(sql, WITHDRAWAL_RECEIPT_MAIL_JOB)).toEqual([
      { aggregateId: first.id, processed: false },
    ])
    expect(await jobsOf(sql, WITHDRAWAL_ALERT_JOB)).toEqual([
      { aggregateId: first.id, processed: false },
    ])

    const sentMail: EmailMessage[] = []
    const sentAlerts: { title: string; body: string }[] = []
    const sender: EmailSender = {
      send: (message) => {
        sentMail.push(message)
        return Promise.resolve({
          ok: true,
          accepted: Array.isArray(message.to) ? message.to : [message.to],
          duplicates: [],
        })
      },
    }
    const { log } = capturingLogger()
    const worker = createOutboxProcessor({
      sql,
      log,
      mail: {
        store: {} as never,
        sender,
        brand: { webAppUrl: "https://app.example.com" },
        log: () => {},
      },
      operatorNotifier: {
        send: (notice) => {
          sentAlerts.push(notice)
          return Promise.resolve({ success: true, error: `` })
        },
      },
    })
    expect((await worker.drainOnce()).failed).toBe(0)
    expect(sentMail).toHaveLength(1)
    expect(sentMail[0].to).toBe("ada@example.com")
    expect(sentMail[0].text).toContain(first.statement)
    expect(sentMail[0].text).toContain(NOW.toISOString())
    expect(sentAlerts).toHaveLength(1)
    expect(sentAlerts[0].body).toContain(first.id)
    expect(sentAlerts[0].body).toContain(groupId)
    expect(sentAlerts[0].body).not.toContain("Ada Lovelace")
    expect(sentAlerts[0].body).not.toContain("ada@example.com")

    await sql`DELETE FROM auth_users WHERE id = ${submitterId}`
    const kept = await readWithdrawalsOf(sql, groupId)
    expect(kept).toHaveLength(1)
    expect(kept[0].id).toBe(first.id)
    expect(
      (await sql<{ userId: number | null }[]>`
        SELECT user_id FROM billing_withdrawals WHERE id = ${first.id}
      `)[0].userId,
    ).toBeNull()
    expect(ownerId).toBeGreaterThan(0)

    await wipeDatabase(sql)
    expect(await sql`SELECT 1 FROM billing_withdrawals`).toEqual([])
  })
})

Deno.test("withdrawalReceiptMailJob skips when sender is null and throws on send failure", async () => {
  await withSchema(async (sql) => {
    const { ownerId, groupId } = await seedGroup(sql)
    const billing = new PostgresBillingRepository(sql)
    const saved = (await billing.recordWithdrawal({
      id: uuidV7(),
      groupId,
      userId: ownerId,
      contractKind: "purchase",
      contractId: "p_1",
      contractLabel: "credits",
      buyerName: "Ada Lovelace",
      buyerEmail: "ada@example.com",
      submittedAt: NOW,
    }))!
    expect(saved).not.toBeNull()
    expect(await jobsOf(sql, WITHDRAWAL_RECEIPT_MAIL_JOB)).toEqual([
      { aggregateId: saved.id, processed: false },
    ])
    expect(await jobsOf(sql, WITHDRAWAL_ALERT_JOB)).toEqual([
      { aggregateId: saved.id, processed: false },
    ])

    const skipped = withdrawalReceiptMailJob({
      sql,
      sender: null,
      brand: { webAppUrl: "https://app.example.com" },
      log: () => {},
    })
    await skipped({ aggregateId: saved.id } as Parameters<typeof skipped>[0])

    const logs: string[] = []
    const failing = withdrawalReceiptMailJob({
      sql,
      sender: {
        send: () =>
          Promise.resolve({
            ok: false,
            error: "smtp down",
            accepted: [],
            rejected: ["ada@example.com"],
            duplicates: [],
          }),
      },
      brand: { webAppUrl: "https://app.example.com" },
      log: (line) => logs.push(line),
    })
    await expect(failing({ aggregateId: saved.id } as Parameters<typeof failing>[0]))
      .rejects.toThrow("withdrawal receipt mail not sent")
    expect(logs.some((line) => line.startsWith("error:"))).toBe(true)
    expect(logs.join(" ")).not.toContain("ada@example.com")
  })
})

Deno.test("handover hides the previous owner's withdrawal while admin reads purchase-only withdrawals", async () => {
  await withSchema(async (sql) => {
    const { ownerId: firstOwnerId, groupId } = await seedGroup(sql)
    const secondOwnerId = await insertUser(sql)
    const operatorId = await insertUser(sql)
    const purchaseId = uuidV7()
    const groups = new PostgresGroupRepository(sql)
    await sql`
      INSERT INTO group_members (group_id, user_id, role)
      VALUES (${groupId}, ${secondOwnerId}, ${GroupRole.ADMIN})
    `
    await sql`
      INSERT INTO billing_purchases (
        id, group_id, checkout_id, product_id, quantity, amount, currency, decimals, purchased_at
      ) VALUES (
        ${purchaseId}, ${groupId}, 'cs_1', 'credits', 1, 1500, 'EUR', 2, ${DAYS_AGO(3)}
      )
    `
    const billing = new PostgresBillingRepository(sql)
    const dependencies = {
      billing,
      groups: { roleOf: (id: string, userId: number) => billing.lockedRoleOf(id, userId) },
      provider: {} as BillingProvider,
      webAppUrl: "https://app.example.com",
      log: () => {},
      graceDays: 7,
      trialRequiresCard: true,
      promotionCodes: false,
      tax: false,
      referrals: false,
      countNotes: () => Promise.resolve(0),
      now: () => NOW,
      plans: TEST_PLANS,
    }
    const commands = new CommandBus()
    commands.use(createSessionGate([]))
    commands.register(BillingWithdrawCommand, createBillingWithdrawHandler(dependencies))
    const queries = new QueryBus()
    queries.use(createSessionGate([]))
    queries.register(BillingGetQuery, createBillingGetHandler(dependencies))
    const route = createBillingRoute({
      get: (query) => queries.execute(query),
      checkout: () => Promise.reject(new Error("not used")),
      portal: () => Promise.reject(new Error("not used")),
      purchase: () => Promise.reject(new Error("not used")),
      withdraw: (command) => commands.execute(command),
      expectedOrigin: "http://local",
    })
    const callGroup = (userId: number, method: string, path: string, body?: unknown) => {
      const app = new Hono<APIContext>()
      app.use("*", async (c, next) => {
        c.set("requestId", "req-handover")
        c.set("auth", buildAuthData({ user: { id: userId }, session: { userId } }))
        await next()
      })
      app.route("/groups/:groupId/billing", route)
      return app.request(`http://local/groups/${groupId}/billing${path}`, {
        method,
        headers: {
          "content-type": "application/json",
          cookie: "sessionIdToken=1:token",
          origin: "http://local",
          "sec-fetch-site": "same-origin",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
    }

    const firstRes = await callGroup(firstOwnerId, "POST", "/withdraw", {
      contractKind: "purchase",
      contractId: purchaseId,
      buyerName: "Ada Lovelace",
      buyerEmail: "ada@example.com",
    })
    expect(firstRes.status).toBe(200)
    const { withdrawal: saved } = await firstRes.json()

    await groups.transferOwnership(groupId, secondOwnerId, firstOwnerId)

    const getText = await (await callGroup(secondOwnerId, "GET", "")).text()
    expect(JSON.parse(getText).billing.withdrawals).toEqual([])
    expect(JSON.parse(getText).billing.withdrawableContracts).toEqual([])
    expect(getText).not.toContain("Ada Lovelace")
    expect(getText).not.toContain("ada@example.com")
    expect(getText).not.toContain(saved.statement)

    const repeatRes = await callGroup(secondOwnerId, "POST", "/withdraw", {
      contractKind: "purchase",
      contractId: purchaseId,
      buyerName: "New Owner",
      buyerEmail: "new@example.com",
    })
    const repeatText = await repeatRes.text()
    expect(repeatRes.status).toBe(409)
    expect(JSON.parse(repeatText).error.reason).toBe("WITHDRAWAL_NOT_ELIGIBLE")
    expect(repeatText).not.toContain("Ada Lovelace")
    expect(repeatText).not.toContain("ada@example.com")
    expect(repeatText).not.toContain(saved.statement)

    const conflictResult = await billing.recordWithdrawal({
      id: uuidV7(),
      groupId,
      userId: secondOwnerId,
      contractKind: "purchase",
      contractId: purchaseId,
      contractLabel: "credits",
      buyerName: "New Owner",
      buyerEmail: "new@example.com",
      submittedAt: NOW,
    })
    expect(conflictResult).toBeNull()

    const sameUserResult = await billing.recordWithdrawal({
      id: uuidV7(),
      groupId,
      userId: firstOwnerId,
      contractKind: "purchase",
      contractId: purchaseId,
      contractLabel: "credits",
      buyerName: "Ada Lovelace",
      buyerEmail: "ada@example.com",
      submittedAt: NOW,
    })
    expect(sameUserResult?.id).toBe(saved.id)
    expect(await readWithdrawalsOf(sql, groupId, secondOwnerId)).toEqual([])

    const adminRoute = createAdminRoute({
      auth: testSessionGuards(),
      mutationGuards: testMutationGuards,
      modules: [
        createAdminBillingRoutes({
          limit: async (_c, next) => await next(),
          store: createAdminBillingStore(sql),
          billing: { provider: {} as never, graceDays: 7, dashboardUrl: null, pricingUrl: null },
          now: () => NOW,
        }),
      ],
    })
    const adminApp = mountRoute(
      "/admin",
      adminRoute,
      buildAuthData({ user: { id: operatorId, role: UserRole.OPERATOR } }),
    )
    expect(
      (await adminApp.request(`${API_URL}/admin/billing/${groupId}`, {
        headers: { ...sameOriginHeaders },
      })).status,
    ).toBe(404)
    const adminRes = await adminApp.request(`${API_URL}/admin/billing/${groupId}/withdrawals`, {
      headers: { ...sameOriginHeaders },
    })
    expect(adminRes.status).toBe(200)
    expect(await adminRes.json()).toEqual({ withdrawals: [saved] })
  })
})
