/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import {
  BillingEventType,
  BillingPeriod,
  type BillingProvider,
  type CancelAtPeriodEndRequest,
  type CheckoutRequest,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  ADMIN_BILLING_NO_FILTER,
  BillingCheckoutCommand,
  BillingError,
  FREE_PLAN_ID,
  personalReference,
  PRO_PLAN_ID,
  type Product,
} from "@domain/billing"
import { AccountDeletionBlockReason } from "@domain/identity"
import { accountDeletionBlockers } from "@server/auth/account-deletion.ts"
import { readAdminUserParts } from "@server/auth/admin-users.ts"
import {
  listAdminBillingCustomers,
  readAdminBillingFigures,
} from "@server/billing/admin-billing.ts"
import { HANDOVER_CANCEL_JOB } from "@server/billing/handover-cancel.ts"
import { queueMissedOwnedPlanCancels } from "@server/billing/owned-plans.ts"
import { PostgresPersonalBillingRepository } from "@server/billing/personal-billing.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { refusalOf } from "@server/billing/subscription-store.ts"
import { readAdminGroup } from "@server/groups/admin-groups.ts"
import { buildDataExport } from "@server/jobs/data-export.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { TEST_PLANS, TEST_USER_PLAN } from "../../libs/domain/billing/test-plans.ts"
import { createBillingCheckoutHandler } from "../../apps/api/features/billing/handlers.ts"
import { unzip } from "./data-export-zip.ts"
import { insertUser, team, withSchema } from "./group-team.ts"
import { JOBS_ON_TEST_PLANS } from "./jobs-on-test-plans.ts"

/**
 * A subscription Stripe ends on a date (`cancel_at`) with its period-end flag off, as the portal
 * leaves it in flexible billing mode (https://github.com/spy4x/seed/issues/2641), against a real
 * Postgres built from schema.sql. Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME"
 * (`test:integration:throwaway`); it fails when they are missing.
 */

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date()
const PERIOD_END = new Date(NOW.getTime() + 10.5 * DAY)
/** A date after the next renewal. */
const LATER = new Date(NOW.getTime() + 100 * DAY)

let events = 0

/** One webhook event about the group's or person's subscription, a second after the last one. */
function event(
  reference: string,
  subscription: Partial<SubscriptionEvent["subscription"]>,
  occurredAt = new Date(NOW.getTime() - DAY + ++events * 1000),
): SubscriptionEvent {
  return {
    id: uuidV7(),
    type: BillingEventType.SubscriptionUpdated,
    occurredAt,
    subscription: {
      id: `sub_${reference}`,
      customerId: `cus_${reference}`,
      status: SubscriptionStatus.Active,
      planId: PRO_PLAN_ID,
      priceId: "price_pro",
      period: BillingPeriod.Monthly,
      currentPeriodEnd: PERIOD_END,
      cancelAtPeriodEnd: false,
      cancelAt: null,
      trialEnd: null,
      quantity: 5,
      reference,
      ...subscription,
    },
  }
}

/** The kinds of the group's queued jobs. */
async function jobsOf(sql: postgres.Sql, groupId: string): Promise<string[]> {
  return (await sql<{ eventKind: string }[]>`
    SELECT event_kind FROM outbox_events WHERE aggregate_id = ${groupId} ORDER BY created_at, id
  `).map((row) => row.eventKind)
}

/** The worker over every job, with what its provider was asked to cancel and the mails it sent. */
function worker(sql: postgres.Sql) {
  const cancels: CancelAtPeriodEndRequest[] = []
  const sent: EmailMessage[] = []
  const provider = {
    setCancelAtPeriodEnd(request: CancelAtPeriodEndRequest) {
      cancels.push(request)
      return Promise.resolve({ ok: true, value: { id: request.subscriptionId } })
    },
    updateQuantity: () => Promise.reject(new Error("no seat change in these tests")),
  } as unknown as BillingProvider
  const sender = {
    send(message: EmailMessage) {
      sent.push(message)
      return Promise.resolve({ ok: true, id: String(sent.length) })
    },
  } as unknown as EmailSender
  const processor = createOutboxProcessor({
    sql,
    mail: {
      store: {} as never,
      sender,
      brand: { webAppUrl: "http://app.localhost" },
      log: () => {},
    },
    provider,
    graceDays: 7,
    trialRequiresCard: true,
    jobs: JOBS_ON_TEST_PLANS,
  })
  return { cancels, sent, drain: async () => (await processor.drainOnce()).failed }
}

/** The checkout the API runs, and what it asked the provider for. */
function checkoutOf(sql: postgres.Sql, { repository, groupId }: Awaited<ReturnType<typeof team>>) {
  const requests: CheckoutRequest[] = []
  const provider = {
    createCheckout(request: CheckoutRequest) {
      requests.push(request)
      return Promise.resolve({ ok: true, value: { id: "cs_1", url: "https://pay.example/cs" } })
    },
  } as unknown as BillingProvider
  const checkout = createBillingCheckoutHandler({
    billing: new PostgresBillingRepository(sql, TEST_PLANS),
    groups: {
      roleOf: async (id, userId) => (await repository.getForMember(id, userId))?.role ?? null,
    },
    provider,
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
  })
  const run = (userId: number) =>
    checkout(
      new BillingCheckoutCommand({
        groupId,
        actor: { userId } as BillingCheckoutCommand["data"]["actor"],
        planId: PRO_PLAN_ID,
        period: BillingPeriod.Monthly,
      }),
    ).then(() => "opened", (error) => {
      if (error instanceof BillingError) return error.code
      throw error
    })
  return { requests, run }
}

Deno.test("a group's end date follows the newest event, set and taken back", async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    const cancelAt = async () => (await billing.get(groupId))?.cancelAt

    await billing.applyEvent(event(groupId, { cancelAt: PERIOD_END }))
    expect(await cancelAt()).toEqual(PERIOD_END)

    const stale = new Date(NOW.getTime() - 5 * DAY)
    await billing.applyEvent(event(groupId, { cancelAt: null }, stale))
    expect(await cancelAt()).toEqual(PERIOD_END)

    await billing.applyEvent(event(groupId, { cancelAt: LATER }))
    expect(await cancelAt()).toEqual(LATER)

    // A provider that leaves the field out has no date.
    await billing.applyEvent(event(groupId, { cancelAt: undefined }))
    expect(await cancelAt()).toBeNull()
  })
})

Deno.test("a personal subscription keeps its end date, on the account and in the person's data export", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    const personal = new PostgresPersonalBillingRepository(sql)
    const plan = { planId: TEST_USER_PLAN.id }

    await billing.applyEvent(event(personalReference(userId), { ...plan, cancelAt: PERIOD_END }))

    expect((await personal.get(userId))?.cancelAt).toEqual(PERIOD_END)
    const files = unzip(await buildDataExport(sql, userId, NOW))
    expect(JSON.parse(files["data.json"]).sections.personal_subscription).toMatchObject([
      { cancelAtPeriodEnd: false, cancelAt: PERIOD_END.toISOString() },
    ])

    await billing.applyEvent(event(personalReference(userId), plan))
    expect((await personal.get(userId))?.cancelAt).toBeNull()
  })
})

Deno.test("the owner's data export lists the end date of their group's subscription", async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    await new PostgresBillingRepository(sql, TEST_PLANS)
      .applyEvent(event(groupId, { cancelAt: PERIOD_END }))

    const files = unzip(await buildDataExport(sql, owner, NOW))

    expect(JSON.parse(files["data.json"]).sections.subscriptions).toMatchObject([
      { groupId, cancelAtPeriodEnd: false, cancelAt: PERIOD_END.toISOString() },
    ])
  })
})

Deno.test("the owner is mailed once that the plan ends, with its date", async (t) => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    const owned = async (email: string) => {
      const { groupId, owner } = await team(sql)
      await sql`INSERT INTO auth_email_owners (email, user_id) VALUES (${email}, ${owner})`
      await sql`
        INSERT INTO auth_keys (user_id, method, subject, email, secret, proven_at)
        VALUES (${owner}, 'password', ${email}, ${email}, 'hash', now())
      `
      return groupId
    }
    /** The group's plan-ending notices waiting to be mailed. */
    const waiting = async (groupId: string) =>
      (await jobsOf(sql, groupId)).filter((kind) => kind === "billing.plan-ending-mail").length

    await t.step("once, whichever field says so first and however the date moves", async () => {
      const groupId = await owned("dated@example.com")
      await billing.applyEvent(event(groupId, {}))
      expect(await waiting(groupId)).toBe(0)

      await billing.applyEvent(event(groupId, { cancelAt: PERIOD_END }))
      expect(await waiting(groupId)).toBe(1)

      await billing.applyEvent(event(groupId, { cancelAt: LATER }))
      await billing.applyEvent(event(groupId, { cancelAt: LATER, cancelAtPeriodEnd: true }))
      await billing.applyEvent(event(groupId, { cancelAt: PERIOD_END }))
      expect(await waiting(groupId)).toBe(1)

      const { sent, drain } = worker(sql)
      expect(await drain()).toBe(0)
      const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" })
        .format(PERIOD_END)
      expect(sent.map((mail) => mail.to)).toEqual(["dated@example.com"])
      expect(sent[0].subject).toContain(`ends on ${day}`)
    })

    await t.step("with the date it ends, not the earlier end of its trial", async () => {
      const groupId = await owned("trial@example.com")
      const trial = { status: SubscriptionStatus.Trialing, trialEnd: PERIOD_END }
      await billing.applyEvent(event(groupId, { ...trial, cancelAt: LATER }))

      const { sent, drain } = worker(sql)
      expect(await drain()).toBe(0)
      const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" })
        .format(LATER)
      expect(sent.map((mail) => mail.to)).toEqual(["trial@example.com"])
      expect(sent[0].subject).toContain(`ends on ${day}`)
    })

    await t.step("never when the date is taken back before the mail goes out", async () => {
      const groupId = await owned("undone@example.com")
      await billing.applyEvent(event(groupId, { cancelAt: PERIOD_END }))
      await billing.applyEvent(event(groupId, {}))
      expect(await waiting(groupId)).toBe(1)

      const { sent, drain } = worker(sql)
      expect(await drain()).toBe(0)
      expect(sent).toEqual([])
    })
  })
})

Deno.test("a group handed over after a portal cancellation lets the new owner check out at once", async () => {
  await withSchema(async (sql) => {
    const members = await team(sql)
    const { repository, groupId, owner, admin } = members
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    await billing.applyEvent(event(groupId, { cancelAt: PERIOD_END }))
    const { requests, run } = checkoutOf(sql, members)
    expect(await run(owner)).toBe("ALREADY_SUBSCRIBED")

    expect(await repository.transferOwnership(groupId, admin, owner)).toBe(true)

    expect(await jobsOf(sql, groupId)).toContain(HANDOVER_CANCEL_JOB)
    expect(await run(admin)).toBe("opened")
    expect(requests).toMatchObject([{ trialDays: 11 }])
  })
})

Deno.test("a group handed over with a later end date blocks the new owner until period-end cancel", async () => {
  await withSchema(async (sql) => {
    const members = await team(sql)
    const { repository, groupId, owner, admin } = members
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    await billing.applyEvent(event(groupId, { cancelAt: LATER }))

    expect(await repository.transferOwnership(groupId, admin, owner)).toBe(true)

    expect(await jobsOf(sql, groupId)).toContain(HANDOVER_CANCEL_JOB)
    const { cancels, drain } = worker(sql)
    expect(await drain()).toBe(0)
    expect(cancels).toMatchObject([
      { subscriptionId: `sub_${groupId}`, cancelAtPeriodEnd: true },
    ])
    const { requests, run } = checkoutOf(sql, members)
    expect(await run(admin)).toBe("ALREADY_SUBSCRIBED")

    await billing.applyEvent(event(groupId, { cancelAt: LATER, cancelAtPeriodEnd: true }))

    expect(await run(admin)).toBe("opened")
    expect(requests).toMatchObject([{ trialDays: 11 }])
  })
})

Deno.test("the admin panel counts, lists and dates a subscription with an end date as ending", async () => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    const subscribed = async (subscription: Partial<SubscriptionEvent["subscription"]>) => {
      const { groupId } = await team(sql)
      await billing.applyEvent(event(groupId, subscription))
      return groupId
    }
    const dated = await subscribed({ cancelAt: LATER })
    const flagged = await subscribed({ cancelAtPeriodEnd: true })
    await subscribed({})
    await subscribed({ status: SubscriptionStatus.Canceled, cancelAt: PERIOD_END })

    expect((await readAdminBillingFigures(sql, NOW, TEST_PLANS)).ending).toBe(2)
    const page = await listAdminBillingCustomers(
      sql,
      { ...ADMIN_BILLING_NO_FILTER, status: "ending" },
      25,
    )
    expect(page.counts.ending).toBe(2)
    expect(page.customers.map(({ groupId, cancelAt }) => [groupId, cancelAt]).sort()).toEqual(
      [[dated, LATER.toISOString()], [flagged, null]].sort(),
    )
    expect((await readAdminGroup(sql, dated, 7))?.billing).toMatchObject({
      cancelAtPeriodEnd: false,
      cancelAt: LATER.toISOString(),
    })
  })
})

Deno.test("the admin panel shows the free plan once the end date has passed", async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    const planId = async () => (await readAdminGroup(sql, groupId, 7))?.group.planId

    await billing.applyEvent(event(groupId, { cancelAt: PERIOD_END }))
    expect(await planId()).toBe(PRO_PLAN_ID)

    await billing.applyEvent(event(groupId, { cancelAt: new Date(NOW.getTime() - 1000) }))
    expect(await planId()).toBe(FREE_PLAN_ID)
  })
})

Deno.test("an account is told the day its group's plan ends before it can be deleted", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const { groupId } = await team(sql)
    // A group of one, so its plan is the only reason.
    await sql`DELETE FROM group_members WHERE group_id = ${groupId}`
    await sql`UPDATE groups SET owner_user_id = ${userId} WHERE id = ${groupId}`
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    const blocker = async (subscription: Partial<SubscriptionEvent["subscription"]>) => {
      await billing.applyEvent(event(groupId, subscription))
      const [{ reason, endsAt }] = await accountDeletionBlockers(sql, userId)
      return { reason, endsAt }
    }

    expect(await blocker({ cancelAt: LATER })).toEqual({
      reason: AccountDeletionBlockReason.PlanEnding,
      endsAt: LATER.toISOString(),
    })
    expect(await blocker({ cancelAt: LATER, cancelAtPeriodEnd: true })).toEqual({
      reason: AccountDeletionBlockReason.PlanEnding,
      endsAt: PERIOD_END.toISOString(),
    })
    expect(await blocker({})).toEqual({
      reason: AccountDeletionBlockReason.Subscription,
      endsAt: null,
    })
  })
})

Deno.test("past-due recovery with cancel_at queues the plan-ending notice once", async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    const kinds = (kind: string) =>
      jobsOf(sql, groupId).then((all) => all.filter((k) => k === kind))

    await billing.applyEvent(
      event(groupId, { status: SubscriptionStatus.PastDue, cancelAt: PERIOD_END }),
    )
    expect(await kinds("billing.payment-failed-mail")).toHaveLength(1)
    expect(await kinds("billing.plan-ending-mail")).toHaveLength(0)

    await billing.applyEvent(
      event(groupId, { status: SubscriptionStatus.Active, cancelAt: PERIOD_END }),
    )
    expect(await kinds("billing.plan-ending-mail")).toHaveLength(1)

    await billing.applyEvent(event(groupId, { status: SubscriptionStatus.Active, cancelAt: LATER }))
    expect(await kinds("billing.plan-ending-mail")).toHaveLength(1)
  })
})

Deno.test("clearing cancel_at on a trial reschedules the trial-ending reminder", async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    const trial = {
      status: SubscriptionStatus.Trialing,
      trialEnd: new Date(NOW.getTime() + 2 * DAY),
    }
    const trialNotices = () =>
      sql`SELECT id FROM outbox_events WHERE aggregate_id = ${groupId} AND event_kind = 'billing.trial-ending-mail'`

    await billing.applyEvent(event(groupId, { ...trial, cancelAt: PERIOD_END }))
    expect(await trialNotices()).toHaveLength(1)

    expect(await worker(sql).drain()).toBe(0)
    expect(await trialNotices()).toHaveLength(0)

    await billing.applyEvent(event(groupId, { ...trial, cancelAt: null }))
    expect(await trialNotices()).toHaveLength(1)
  })
})

Deno.test("owned-plan cancel skips cancel_at within period and cancels a later date", async () => {
  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    const proOnce: Product = {
      id: "pro-once",
      amount: 4900,
      currency: "EUR",
      grantsPlan: PRO_PLAN_ID,
    }
    const owned = async (subscription: Partial<SubscriptionEvent["subscription"]>) => {
      const { groupId } = await team(sql)
      await billing.applyEvent(event(groupId, subscription))
      await sql`
        INSERT INTO billing_purchases (
          id, group_id, checkout_id, product_id, quantity, amount, currency, decimals, purchased_at
        ) VALUES (
          ${uuidV7()}, ${groupId}, ${`cs_${groupId}`}, ${proOnce.id}, 1, 4900, 'EUR', 2, now()
        )
      `
      return groupId
    }
    const within = await owned({ cancelAt: PERIOD_END })
    const noPeriod = await owned({ currentPeriodEnd: null, cancelAt: PERIOD_END })
    const after = await owned({ cancelAt: LATER })

    expect(await queueMissedOwnedPlanCancels(sql, NOW, TEST_PLANS, [proOnce])).toBe(1)
    expect(await jobsOf(sql, within)).not.toContain("billing.owned-plan-cancel")
    expect(await jobsOf(sql, noPeriod)).not.toContain("billing.owned-plan-cancel")
    expect(await jobsOf(sql, after)).toContain("billing.owned-plan-cancel")
  })
})

Deno.test("refusalOf treats cancel_at within period as stale and a later date as renewing", async () => {
  await withSchema(async (sql) => {
    const sub = (cancelAt: Date | null) => event("ref", { cancelAt }).subscription
    expect(await sql.begin((tx) => refusalOf(tx, sub(PERIOD_END)))).toBe("stale")
    expect(await sql.begin((tx) => refusalOf(tx, sub(LATER)))).toBe("refused")
  })
})

Deno.test("admin person detail and account deletion handle cancel_at", async () => {
  await withSchema(async (sql) => {
    const userId = await insertUser(sql)
    const billing = new PostgresBillingRepository(sql, TEST_PLANS)
    const ownedGroup = async (subscription: Partial<SubscriptionEvent["subscription"]>) => {
      const { groupId } = await team(sql)
      await sql`DELETE FROM group_members WHERE group_id = ${groupId}`
      await sql`UPDATE groups SET owner_user_id = ${userId} WHERE id = ${groupId}`
      await sql`INSERT INTO group_members (group_id, user_id, role, added_by_user_id) VALUES (${groupId}, ${userId}, 4, ${userId})`
      await billing.applyEvent(event(groupId, subscription))
      return groupId
    }
    const within = await ownedGroup({ cancelAt: PERIOD_END })
    const after = await ownedGroup({ cancelAt: LATER })
    await billing.applyEvent(
      event(personalReference(userId), { planId: TEST_USER_PLAN.id, cancelAt: PERIOD_END }),
    )

    const { groups } = await readAdminUserParts(sql, userId)
    expect(groups.find((g) => g.id === within)?.billingContinues).toBe(false)
    expect(groups.find((g) => g.id === after)?.billingContinues).toBe(true)

    const blockers = await accountDeletionBlockers(sql, userId)
    expect(blockers.find((b) => b.groupId === null)).toMatchObject({
      reason: AccountDeletionBlockReason.PlanEnding,
      endsAt: PERIOD_END.toISOString(),
    })
  })
})
