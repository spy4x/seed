/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import {
  BillingEventType,
  BillingPeriod,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  DEFAULT_GRACE_DAYS,
  FREE_PLAN_ID,
  groupPlans,
  personalReference,
  PRO_PLAN_ID,
} from "@domain/billing"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { TEST_PLANS, TEST_USER_PLAN } from "../../libs/domain/billing/test-plans.ts"
import { team, withSchema } from "./group-team.ts"

/**
 * The two plans that count for a group, its own and its current owner's personal one, against a real
 * Postgres built from schema.sql. Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME"
 * (`test:integration:throwaway`); it fails when they are missing.
 */

const DAY = 24 * 60 * 60 * 1000
const T0 = new Date("2026-10-01T10:00:00Z")
const PERIOD_END = new Date(T0.getTime() + 30 * DAY)
const PLANS = [...TEST_PLANS, TEST_USER_PLAN]
const { Trialing, Active, PastDue, Canceled, Incomplete, Paused } = SubscriptionStatus

/** A team with the plans its group gets, and a way to pay for a group's or a person's plan. */
async function setup(sql: postgres.Sql) {
  const people = await team(sql)
  const billing = new PostgresBillingRepository(sql, PLANS)
  let events = 0
  const pay = (
    reference: string,
    subscription: Partial<SubscriptionEvent["subscription"]> = {},
  ) =>
    billing.applyEvent({
      id: uuidV7(),
      type: BillingEventType.SubscriptionUpdated,
      occurredAt: new Date(T0.getTime() + events++ * 1000),
      subscription: {
        id: `sub_${reference}`,
        customerId: `cus_${reference}`,
        status: Active,
        planId: TEST_USER_PLAN.id,
        priceId: "price_1",
        period: BillingPeriod.Monthly,
        currentPeriodEnd: PERIOD_END,
        cancelAtPeriodEnd: false,
        trialEnd: null,
        quantity: 1,
        reference,
        ...subscription,
      },
    })
  return {
    ...people,
    pay,
    payPersonal: (userId: number, subscription: Partial<SubscriptionEvent["subscription"]> = {}) =>
      pay(personalReference(userId), subscription),
    plansOf: (groupId: string, daysLater = 1) =>
      groupPlans(
        billing,
        groupId,
        new Date(T0.getTime() + daysLater * DAY),
        DEFAULT_GRACE_DAYS,
        PLANS,
      ),
  }
}

Deno.test("the owner's personal plan counts for every group they own, next to each group's own plan", async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, pay, payPersonal, plansOf } = await setup(sql)
    const gifted = (await repository.create({ id: uuidV7(), name: "Gifted" }, owner)).group.id
    await sql`
      INSERT INTO billing_gifts (id, group_id, plan_id, reason, given_by, given_at)
      VALUES (${uuidV7()}, ${gifted}, ${PRO_PLAN_ID}, 'test', ${owner}, ${T0})
    `
    await pay(groupId, { planId: PRO_PLAN_ID })
    await payPersonal(owner)

    const owned = await sql<{ id: string }[]>`SELECT id FROM groups WHERE owner_user_id = ${owner}`
    const plans = Object.fromEntries(
      await Promise.all(owned.map(async ({ id }) => [id, await plansOf(id)])),
    )

    const first = owned.find(({ id }) => id !== groupId && id !== gifted)!.id
    expect(plans).toEqual({
      [first]: { planId: FREE_PLAN_ID, ownerPlanId: TEST_USER_PLAN.id },
      [groupId]: { planId: PRO_PLAN_ID, ownerPlanId: TEST_USER_PLAN.id },
      [gifted]: { planId: PRO_PLAN_ID, ownerPlanId: TEST_USER_PLAN.id },
    })
  })
})

Deno.test("a member's personal plan gives a group they do not own nothing", async () => {
  await withSchema(async (sql) => {
    const { groupId, admin, editor, viewer, payPersonal, plansOf } = await setup(sql)
    for (const member of [admin, editor, viewer]) await payPersonal(member)

    expect(await plansOf(groupId)).toEqual({ planId: FREE_PLAN_ID, ownerPlanId: null })
  })
})

Deno.test("an unknown group has no owner's plan", async () => {
  await withSchema(async (sql) => {
    const { owner, payPersonal, plansOf } = await setup(sql)
    await payPersonal(owner)

    expect(await plansOf(uuidV7())).toEqual({ planId: FREE_PLAN_ID, ownerPlanId: null })
  })
})

Deno.test("the owner's personal plan counts only while it is live", async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, payPersonal, plansOf } = await setup(sql)
    const ownerPlan = async (daysLater?: number) => (await plansOf(groupId, daysLater)).ownerPlanId
    expect(await ownerPlan()).toBeNull()

    for (const status of [Incomplete, Paused]) {
      await payPersonal(owner, { status })
      expect(await ownerPlan()).toBeNull()
    }

    await payPersonal(owner, { status: Trialing, trialEnd: new Date(T0.getTime() + 3 * DAY) })
    expect([await ownerPlan(2), await ownerPlan(3)]).toEqual([TEST_USER_PLAN.id, null])

    await payPersonal(owner)
    await payPersonal(owner, { status: PastDue })
    expect([await ownerPlan(6), await ownerPlan(8)]).toEqual([TEST_USER_PLAN.id, null])

    await payPersonal(owner, { cancelAtPeriodEnd: true })
    expect([await ownerPlan(29), await ownerPlan(30)]).toEqual([TEST_USER_PLAN.id, null])

    await payPersonal(owner, { status: Canceled })
    expect(await ownerPlan()).toBeNull()
  })
})

Deno.test("a personal subscription to a group's plan or an unknown one counts for no group", async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, payPersonal, plansOf } = await setup(sql)
    for (const planId of [PRO_PLAN_ID, "gone"]) {
      await payPersonal(owner, { planId })
      expect(await plansOf(groupId)).toEqual({ planId: FREE_PLAN_ID, ownerPlanId: null })
    }
  })
})

Deno.test("a transfer swaps the old owner's personal plan for the new owner's at once", async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, admin, payPersonal, plansOf } = await setup(sql)
    await payPersonal(owner)
    expect((await plansOf(groupId)).ownerPlanId).toBe(TEST_USER_PLAN.id)

    expect(await repository.transferOwnership(groupId, admin, owner)).toBe(true)
    expect((await plansOf(groupId)).ownerPlanId).toBeNull()

    await payPersonal(admin)
    await payPersonal(owner, { status: Canceled })
    expect((await plansOf(groupId)).ownerPlanId).toBe(TEST_USER_PLAN.id)
  })
})
