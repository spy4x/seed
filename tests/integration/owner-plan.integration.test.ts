/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { CommandBus } from "@spy4x/platform/cqrs"
import { createEnvReader } from "@spy4x/server/config"
import {
  BillingEventType,
  BillingPeriod,
  type BillingProvider,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BillingGetQuery,
  DEFAULT_GRACE_DAYS,
  FREE_PLAN_ID,
  groupPlans,
  personalReference,
  type Plan,
  PlanError,
  PlanSubject,
  PRO_PLAN_ID,
  UNLIMITED,
} from "@domain/billing"
import { GroupInvitationCreateCommand, GroupMemberRoleCommand, GroupRole } from "@domain/groups"
import { UserMFAStatus } from "@domain/identity"
import { NoteCreateCommand } from "@domain/notes"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { readBillingSetup } from "@server/billing/setup.ts"
import { createEntitlementGate } from "../../apps/api/cqrs/entitlement-gate.ts"
import { ENTITLEMENT_NEEDS } from "../../apps/api/cqrs/entitlement-needs.ts"
import {
  createAdminFileCaps,
  createAttachmentPlansOf,
  createGroupPlanOf,
  createInvitationPlanOf,
  createPlanOf,
  createSeatPriced,
} from "../../apps/api/features/billing/config.ts"
import { createBillingGetHandler } from "../../apps/api/features/billing/handlers.ts"
import { createFreeGroupCap } from "../../apps/api/features/groups/free-group-cap.ts"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_USER_PLAN,
  testLimits,
  testUsage,
} from "../../libs/domain/billing/test-plans.ts"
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
async function setup(sql: postgres.Sql, catalog: readonly Plan[] = PLANS) {
  const people = await team(sql)
  const billing = new PostgresBillingRepository(sql, catalog)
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
    billing,
    pay,
    payPersonal: (userId: number, subscription: Partial<SubscriptionEvent["subscription"]> = {}) =>
      pay(personalReference(userId), subscription),
    plansOf: (groupId: string, daysLater = 1) =>
      groupPlans(
        billing,
        groupId,
        new Date(T0.getTime() + daysLater * DAY),
        DEFAULT_GRACE_DAYS,
        catalog,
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

const NOTES_PLAN_SHAPE = {
  entitlements: {
    features: { memberRoles: false },
    limits: testLimits(null, {
      maxNotes: 20,
      maxMembers: 2,
      maxAttachments: 50,
      storageBytes: 100,
    }),
  },
  attachments: { maxFileBytes: 500, maxPerRecord: 2 },
}
const MEMBERS_PLAN_SHAPE = {
  entitlements: {
    features: { memberRoles: true },
    limits: testLimits(null, {
      maxNotes: 5,
      maxMembers: 10,
      maxAttachments: 5,
      storageBytes: 1000,
    }),
  },
  attachments: { maxFileBytes: 100, maxPerRecord: 10 },
}
const MIXED_CATALOG: readonly Plan[] = [
  { ...TEST_FREE_PLAN, id: FREE_PLAN_ID, ...NOTES_PLAN_SHAPE },
  { ...TEST_FREE_PLAN, id: "group-members", subject: PlanSubject.Group, ...MEMBERS_PLAN_SHAPE },
  { ...TEST_USER_PLAN, id: "owner-members", ...MEMBERS_PLAN_SHAPE },
  { ...TEST_USER_PLAN, id: "owner-notes", ...NOTES_PLAN_SHAPE },
]
const BILLING_ON = readBillingSetup(createEnvReader({ BILLING_PROVIDER: "fake" }), "dev", {
  webhooks: true,
})
const BILLING_OFF = readBillingSetup(createEnvReader({ BILLING_PROVIDER: "off" }), "dev", {
  webhooks: true,
})
const UNUSED_BILLING = {
  get: () => Promise.reject(new Error("billing is off")),
  giftOf: () => Promise.reject(new Error("billing is off")),
  purchasedProductsOf: () => Promise.reject(new Error("billing is off")),
  ownerSubscriptionOf: () => Promise.reject(new Error("billing is off")),
}

function gateBus(
  billing: PostgresBillingRepository,
  roleOf: (groupId: string, userId: number) => Promise<GroupRole | null>,
  counts: { notes: number; members: number },
) {
  const ran: { command: string; allowance?: number | null }[] = []
  const bus = new CommandBus()
  bus.use(createEntitlementGate({
    billingEnabled: true,
    planOf: createPlanOf(billing, BILLING_ON, MIXED_CATALOG),
    roleOf,
    usage: testUsage({
      maxNotes: () => Promise.resolve(counts.notes),
      maxMembers: () => Promise.resolve(counts.members),
    }),
    plans: MIXED_CATALOG,
  }, ENTITLEMENT_NEEDS))
  bus.register(NoteCreateCommand, (command) => {
    ran.push({ command: "note.create", allowance: command.allowance })
    return Promise.resolve({ note: {} as never, created: true })
  })
  bus.register(GroupInvitationCreateCommand, (command) => {
    ran.push({ command: "group.invite", allowance: command.allowance })
    return Promise.resolve({ invitation: {} as never, token: "", mailSent: false })
  })
  bus.register(GroupMemberRoleCommand, () => {
    ran.push({ command: "group.setRole" })
    return Promise.resolve({ member: {} as never })
  })
  return { bus, ran }
}

const actorOf = (userId: number) => ({ userId, userMfa: UserMFAStatus.NOT_CONFIGURED })
const noteCmd = (groupId: string, userId: number) =>
  new NoteCreateCommand({
    actor: actorOf(userId) as never,
    groupId,
    id: uuidV7(),
    title: "A",
    body: "",
  })
const inviteCmd = (groupId: string, userId: number) =>
  new GroupInvitationCreateCommand({
    actor: actorOf(userId) as never,
    groupId,
    role: GroupRole.EDITOR,
    expiresInDays: 7,
    maxUses: 1,
    email: null,
    sendEmail: false,
    acceptSeatPrice: false,
  })
const roleCmd = (groupId: string, userId: number, targetId: number) =>
  new GroupMemberRoleCommand({
    actor: actorOf(userId) as never,
    groupId,
    userId: targetId,
    role: GroupRole.EDITOR,
  })

Deno.test("API checks combine the group plan and the owner's personal plan on Postgres", async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, viewer, billing, pay, payPersonal } = await setup(
      sql,
      MIXED_CATALOG,
    )
    const roleOf = async (id: string, userId: number) =>
      (await repository.getForMember(id, userId))?.role ?? null
    const attachmentsOf = createAttachmentPlansOf(billing, BILLING_ON, MIXED_CATALOG)
    const invitationsOf = createInvitationPlanOf(billing, BILLING_ON, MIXED_CATALOG)
    const fileCapsOf = createAdminFileCaps(billing, BILLING_ON, MIXED_CATALOG)
    const groupPlan = createGroupPlanOf(billing, BILLING_ON, MIXED_CATALOG)

    // Group wins maxNotes (20), maxAttachments (50), maxFileBytes (500);
    // owner personal plan wins maxMembers (10), memberRoles (true), storageBytes (1000), maxPerRecord (10).
    await payPersonal(owner, {
      planId: "owner-members",
      currentPeriodEnd: new Date(Date.now() + 30 * DAY),
    })
    const lifted = gateBus(billing, roleOf, { notes: 19, members: 9 })
    await lifted.bus.execute(noteCmd(groupId, owner))
    await lifted.bus.execute(inviteCmd(groupId, owner))
    await lifted.bus.execute(roleCmd(groupId, owner, viewer))
    expect(lifted.ran).toEqual([
      { command: "note.create", allowance: 20 },
      { command: "group.invite", allowance: 10 },
      { command: "group.setRole" },
    ])
    expect(await invitationsOf(groupId)).toEqual({ maxMembers: 10, memberRoles: true })
    expect(await attachmentsOf(groupId)).toMatchObject({
      limits: { maxAttachments: 50, storageBytes: 1000 },
      rules: { maxFileBytes: 500, maxPerRecord: 10 },
    })
    expect(await fileCapsOf(groupId)).toEqual({ maxFiles: 50, maxBytes: 1000 })

    // Payment identity ignores the owner's personal plan on Free groups (Home, Team, Free 3).
    await repository.create({ id: uuidV7(), name: "Free 3" }, owner)
    expect(await groupPlan(groupId)).toBe(FREE_PLAN_ID)
    const freeCap = createFreeGroupCap({
      billingEnabled: true,
      ownedGroupIds: (userId) => repository.listOwnedIds(userId),
      planOf: groupPlan,
    })
    await expect(freeCap(owner)).rejects.toMatchObject({ code: "FREE_GROUP_LIMIT_REACHED" })
    expect(await createSeatPriced(billing, roleOf, true, MIXED_CATALOG)(groupId, owner)).toBe(false)

    // Reverse: group wins members/roles/storage/perRecord, owner personal plan wins notes/attachments/fileBytes.
    await pay(groupId, {
      planId: "group-members",
      currentPeriodEnd: new Date(Date.now() + 30 * DAY),
    })
    await payPersonal(owner, {
      planId: "owner-notes",
      currentPeriodEnd: new Date(Date.now() + 30 * DAY),
    })
    const reversed = gateBus(billing, roleOf, { notes: 19, members: 9 })
    await reversed.bus.execute(noteCmd(groupId, owner))
    await reversed.bus.execute(inviteCmd(groupId, owner))
    await reversed.bus.execute(roleCmd(groupId, owner, viewer))
    expect(reversed.ran).toEqual([
      { command: "note.create", allowance: 20 },
      { command: "group.invite", allowance: 10 },
      { command: "group.setRole" },
    ])
    expect(await invitationsOf(groupId)).toEqual({ maxMembers: 10, memberRoles: true })
    expect(await attachmentsOf(groupId)).toMatchObject({
      limits: { maxAttachments: 50, storageBytes: 1000 },
      rules: { maxFileBytes: 500, maxPerRecord: 10 },
    })
    expect(await fileCapsOf(groupId)).toEqual({ maxFiles: 50, maxBytes: 1000 })

    // Billing off lifts every cap and keeps Free's file rules without reading billing.
    expect(await createInvitationPlanOf(UNUSED_BILLING, BILLING_OFF, MIXED_CATALOG)(groupId))
      .toEqual({ maxMembers: null, memberRoles: true })
    expect(await createAttachmentPlansOf(UNUSED_BILLING, BILLING_OFF, MIXED_CATALOG)(groupId))
      .toEqual({ limits: UNLIMITED.limits, rules: NOTES_PLAN_SHAPE.attachments })
    expect(await createAdminFileCaps(UNUSED_BILLING, BILLING_OFF, MIXED_CATALOG)(groupId))
      .toEqual({ maxFiles: null, maxBytes: null })
  })
})

Deno.test("a member's personal plan gives no API check anything, and transfer swaps the owner's plan at once", async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, admin, editor, viewer, billing, payPersonal } = await setup(
      sql,
      MIXED_CATALOG,
    )
    const roleOf = async (id: string, userId: number) =>
      (await repository.getForMember(id, userId))?.role ?? null
    const attachmentsOf = createAttachmentPlansOf(billing, BILLING_ON, MIXED_CATALOG)
    const invitationsOf = createInvitationPlanOf(billing, BILLING_ON, MIXED_CATALOG)
    const fileCapsOf = createAdminFileCaps(billing, BILLING_ON, MIXED_CATALOG)

    // Membership alone lifts nothing.
    const liveEnd = new Date(Date.now() + 30 * DAY)
    for (const member of [admin, editor, viewer]) {
      await payPersonal(member, { planId: "owner-members", currentPeriodEnd: liveEnd })
    }
    const base = gateBus(billing, roleOf, { notes: 0, members: 2 })
    await expect(base.bus.execute(inviteCmd(groupId, owner))).rejects.toThrow(PlanError)
    await expect(base.bus.execute(roleCmd(groupId, owner, viewer))).rejects.toThrow(PlanError)
    expect(await invitationsOf(groupId)).toEqual({ maxMembers: 2, memberRoles: false })
    expect(await attachmentsOf(groupId)).toMatchObject({
      limits: { maxAttachments: 50, storageBytes: 100 },
      rules: { maxFileBytes: 500, maxPerRecord: 2 },
    })
    expect(await fileCapsOf(groupId)).toEqual({ maxFiles: 50, maxBytes: 100 })

    // Owner pays: lifted.
    await payPersonal(owner, { planId: "owner-members", currentPeriodEnd: liveEnd })
    await payPersonal(admin, { status: Canceled, currentPeriodEnd: liveEnd })
    expect(await invitationsOf(groupId)).toEqual({ maxMembers: 10, memberRoles: true })
    expect(await fileCapsOf(groupId)).toEqual({ maxFiles: 50, maxBytes: 1000 })

    // Transfer drops old owner's personal plan immediately across every API check.
    expect(await repository.transferOwnership(groupId, admin, owner)).toBe(true)
    const dropped = gateBus(billing, roleOf, { notes: 0, members: 2 })
    await expect(dropped.bus.execute(inviteCmd(groupId, admin))).rejects.toThrow(PlanError)
    await expect(dropped.bus.execute(roleCmd(groupId, admin, viewer))).rejects.toThrow(PlanError)
    expect(await invitationsOf(groupId)).toEqual({ maxMembers: 2, memberRoles: false })
    expect(await attachmentsOf(groupId)).toMatchObject({
      limits: { maxAttachments: 50, storageBytes: 100 },
      rules: { maxFileBytes: 500, maxPerRecord: 2 },
    })
    expect(await fileCapsOf(groupId)).toEqual({ maxFiles: 50, maxBytes: 100 })

    // New owner pays: lifted immediately.
    await payPersonal(admin, { planId: "owner-members", currentPeriodEnd: liveEnd })
    const swapped = gateBus(billing, roleOf, { notes: 0, members: 9 })
    await swapped.bus.execute(inviteCmd(groupId, admin))
    await swapped.bus.execute(roleCmd(groupId, admin, viewer))
    expect(swapped.ran).toEqual([
      { command: "group.invite", allowance: 10 },
      { command: "group.setRole" },
    ])
    expect(await invitationsOf(groupId)).toEqual({ maxMembers: 10, memberRoles: true })
    expect(await attachmentsOf(groupId)).toMatchObject({
      limits: { maxAttachments: 50, storageBytes: 1000 },
      rules: { maxFileBytes: 500, maxPerRecord: 10 },
    })
    expect(await fileCapsOf(groupId)).toEqual({ maxFiles: 50, maxBytes: 1000 })
  })
})

Deno.test("group billing read exposes lifting ownerPlanId on Postgres without leaking personal payment fields and tracks transfers", async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, admin, editor, viewer, billing, pay, payPersonal } =
      await setup(sql, MIXED_CATALOG)
    const roleOf = async (id: string, userId: number) =>
      (await repository.getForMember(id, userId))?.role ?? null
    const read = (userId: number, daysLater = 1, notes = 10) => {
      const handler = createBillingGetHandler({
        billing,
        groups: { roleOf },
        provider: {} as BillingProvider,
        webAppUrl: "https://app.example.com",
        log: () => {},
        graceDays: DEFAULT_GRACE_DAYS,
        trialRequiresCard: true,
        promotionCodes: false,
        tax: false,
        referrals: false,
        countNotes: () => Promise.resolve(notes),
        now: () => new Date(T0.getTime() + daysLater * DAY),
        plans: MIXED_CATALOG,
      })
      return handler(new BillingGetQuery({ actor: actorOf(userId) as never, groupId }))
    }

    // Non-owner members' personal plans are ignored.
    for (const member of [admin, editor, viewer]) {
      await payPersonal(member, { planId: "owner-members" })
    }
    expect((await read(owner)).billing).toMatchObject({
      planId: FREE_PLAN_ID,
      ownerPlanId: null,
      notesUsed: 10,
      membersUsed: 5,
    })

    // Owner pays for a lifting personal plan: visible to every member without payment fields.
    await payPersonal(owner, { planId: "owner-members", cancelAtPeriodEnd: true })
    for (const member of [owner, admin, editor, viewer]) {
      expect((await read(member)).billing).toMatchObject({
        planId: FREE_PLAN_ID,
        ownerPlanId: "owner-members",
        notesUsed: 10,
        membersUsed: 5,
        status: null,
        period: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        cancelAt: null,
        trialEnd: null,
        notice: null,
        subscribed: false,
        hasCustomer: false,
        seatPrice: null,
        founding: false,
      })
    }

    // Paid group with an equal/lower owner plan hides ownerPlanId.
    await pay(groupId, { planId: "group-members" })
    expect((await read(owner)).billing).toMatchObject({
      planId: "group-members",
      ownerPlanId: null,
    })

    // Paid group where owner's personal plan lifts maxNotes/maxAttachments/maxFileBytes shows it.
    await payPersonal(owner, { planId: "owner-notes", cancelAtPeriodEnd: false })
    expect((await read(owner)).billing).toMatchObject({
      planId: "group-members",
      ownerPlanId: "owner-notes",
      notesUsed: 10,
      membersUsed: 5,
    })

    // Inactive owner plan is hidden.
    await payPersonal(owner, { planId: "owner-notes", status: Canceled })
    expect((await read(owner)).billing.ownerPlanId).toBeNull()

    // Transfer swaps ownerPlanId immediately (paying -> non-paying -> paying).
    await payPersonal(owner, { planId: "owner-notes", status: Active })
    await payPersonal(admin, { status: Canceled })
    expect((await read(owner)).billing.ownerPlanId).toBe("owner-notes")
    expect(await repository.transferOwnership(groupId, admin, owner)).toBe(true)
    expect((await read(admin)).billing.ownerPlanId).toBeNull()
    await payPersonal(admin, { planId: "owner-notes", status: Active })
    expect((await read(admin)).billing.ownerPlanId).toBe("owner-notes")
  })
})
