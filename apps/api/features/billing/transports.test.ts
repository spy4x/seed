import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import type { BillingProvider, CheckoutRequest, PortalRequest } from "@spy4x/billing"
import { GroupRole } from "@domain/groups"
import {
  BillingCheckoutCommand,
  BillingGetQuery,
  BillingNoticeKind,
  BillingPeriod,
  BillingPortalCommand,
  BillingStatus,
  BillingTrialQuery,
  type Plan,
  type StoredGift,
  type StoredSubscription,
} from "@domain/billing"
import { createSessionGate } from "../../cqrs/session-gate.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import { roles } from "../../_testing/memory-notes.ts"
import type { APIContext } from "../../_types.ts"
import { createBillingRoute, createBillingTrialRoute } from "../../routes/billing.ts"
import {
  createBillingCheckoutHandler,
  createBillingGetHandler,
  createBillingPortalHandler,
  createBillingTrialHandler,
} from "./handlers.ts"
import { apiError } from "../../_testing/api-error.ts"
import { TEST_PLANS, TEST_USER_PLAN } from "../../../../libs/domain/billing/test-plans.ts"

/**
 * The billing route over the real handlers on buses with the session gate, as the API wires them.
 * Only the repository and the provider are stand-ins, so a route that skipped the buses, or a
 * handler that skipped the owner check, fails here.
 */

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
/** Another group of the owner's, which their trial can go to instead. */
const OTHER_GROUP = "0199f0c4-6a1e-7c2d-9b3a-4d5e6f708192"
const OWNER = 1
const ADMIN = 2
const EDITOR = 3
const VIEWER = 4
const STRANGER = 5
/** A caller `stack().call` sends with no session at all. */
const NO_SESSION = 0
/** The time the handlers read; a test that needs another passes it to `stack`. */
const NOW = new Date("2026-10-01T10:00:00Z")

interface Recorder {
  checkouts: CheckoutRequest[]
  portals: PortalRequest[]
}

function fakeProvider(recorder: Recorder): BillingProvider {
  return {
    createCheckout(request) {
      recorder.checkouts.push(request)
      return Promise.resolve({ ok: true, value: { id: "cs_1", url: "https://pay.example/cs_1" } })
    },
    createPortalSession(request) {
      recorder.portals.push(request)
      return Promise.resolve({ ok: true, value: { id: "bps_1", url: "https://pay.example/p" } })
    },
    updateQuantity: () => Promise.reject(new Error("not used")),
    parseEvent: () => Promise.reject(new Error("not used")),
  }
}

function stack(
  {
    subscription = null,
    customer = null,
    enabled = true,
    now = NOW,
    trialRequiresCard = true,
    promotionCodes = false,
    tax = false,
    referrals = false,
    members = 1,
    handedOver = false,
    trialGroup = null,
    trialGroupPurged = false,
    plans = TEST_PLANS,
    gift = null,
  }: {
    /** The group's latest gift, as `giftOf` reads it. */
    gift?: StoredGift | null
    /** The plan catalog: the test catalog unless a test needs another. */
    plans?: readonly Plan[]
    /** The group each person's one trial went to, as `users.trial_group_id` holds it. */
    trialGroup?: string | null
    /** That group was purged since, so `trialOf` no longer finds it. */
    trialGroupPurged?: boolean
    subscription?: StoredSubscription | null
    members?: number
    customer?: string | null
    /** The group's customer was handed over by a transfer; `customer` is then the new owner's. */
    handedOver?: boolean
    enabled?: boolean
    now?: Date
    trialRequiresCard?: boolean
    promotionCodes?: boolean
    tax?: boolean
    referrals?: boolean
  } = {},
) {
  const recorder: Recorder = { checkouts: [], portals: [] }
  const groups = roles({
    [`${groupId}:${OWNER}`]: GroupRole.OWNER,
    [`${groupId}:${ADMIN}`]: GroupRole.ADMIN,
    [`${groupId}:${EDITOR}`]: GroupRole.EDITOR,
    [`${groupId}:${VIEWER}`]: GroupRole.VIEWER,
  })
  // One person's trial, kept the way `claimTrial` keeps it: the first group that claims it has it.
  const trials = new Map<number, string>()
  if (trialGroup) trials.set(OWNER, trialGroup)
  const dependencies = {
    billing: {
      claimTrial: (userId: number, id: string) => {
        if ((trials.get(userId) ?? id) !== id) return Promise.resolve(false)
        trials.set(userId, id)
        return Promise.resolve(true)
      },
      trialOf: (userId: number) => {
        const id = trials.get(userId)
        if (id === undefined) return Promise.resolve(null)
        return Promise.resolve(
          trialGroupPurged
            ? { groupId: null, groupName: null }
            : { groupId: id, groupName: "Family" },
        )
      },
      get: () => Promise.resolve(subscription),
      lockedRoleOf: (id: string, userId: number) => groups.roleOf(id, userId),
      customerOf: () => Promise.resolve(customer),
      membersOf: () => Promise.resolve(members),
      handedOver: () => Promise.resolve(handedOver),
      ownerSubscriptionOf: () => Promise.resolve(null),
      giftOf: () => Promise.resolve(gift),
      referralCodeOf: (id: string) => Promise.resolve(`code of ${id}`),
      purchasesOf: () => Promise.resolve([]),
      purchasedProductsOf: () => Promise.resolve([]),
    },
    groups,
    provider: enabled ? fakeProvider(recorder) : null,
    webAppUrl: "https://app.example.com",
    log: () => {},
    graceDays: 7,
    trialRequiresCard,
    promotionCodes,
    tax,
    referrals,
    countNotes: () => Promise.resolve(0),
    now: () => now,
    plans,
  }
  const commands = new CommandBus()
  commands.use(createSessionGate([]))
  commands.register(BillingCheckoutCommand, createBillingCheckoutHandler(dependencies))
  commands.register(BillingPortalCommand, createBillingPortalHandler(dependencies))
  const queries = new QueryBus()
  queries.use(createSessionGate([]))
  queries.register(BillingGetQuery, createBillingGetHandler(dependencies))
  queries.register(BillingTrialQuery, createBillingTrialHandler(dependencies))
  const trialRoute = createBillingTrialRoute({ trial: (query) => queries.execute(query) })
  const route = createBillingRoute({
    get: (query) => queries.execute(query),
    checkout: (command) => commands.execute(command),
    portal: (command) => commands.execute(command),
    purchase: () => Promise.reject(new Error("not used")),
    expectedOrigin: "http://local",
  })
  const call = (
    userId: number,
    method: string,
    path: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ) => {
    const app = new Hono<APIContext>()
    app.use("*", async (c, next) => {
      c.set("requestId", "req-billing")
      if (userId !== NO_SESSION) {
        c.set("auth", buildAuthData({ user: { id: userId }, session: { userId } }))
      }
      await next()
    })
    app.route("/groups/:groupId/billing", route)
    app.route("/billing/trial", trialRoute)
    const url = path.startsWith("/billing/trial") ? path : `/groups/${groupId}/billing${path}`
    return app.request(`http://local${url}`, {
      method,
      headers: {
        "content-type": "application/json",
        cookie: "sessionIdToken=1:token",
        origin: "http://local",
        "sec-fetch-site": "same-origin",
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }
  return { recorder, call, trials }
}

const PRO: StoredSubscription = {
  groupId,
  providerSubscriptionId: "sub_1",
  planId: "pro",
  status: BillingStatus.Active,
  currentPeriodEnd: new Date("2026-11-01T00:00:00Z"),
  cancelAtPeriodEnd: false,
  cancelAt: null,
  pastDueSince: null,
  trialEnd: null,
  quantity: 1,
  everActive: true,
  period: BillingPeriod.Monthly,
}

async function code(response: Response): Promise<string> {
  return (await apiError(response)).reason ?? ``
}

describe("billing over REST", () => {
  for (
    const [name, userId] of [["admin", ADMIN], ["editor", EDITOR], ["viewer", VIEWER]] as const
  ) {
    it(`refuses checkout and the portal to an ${name} with 403 and never calls the provider`, async () => {
      const { recorder, call } = stack({ customer: "cus_1" })

      const checkout = await call(userId, "POST", "/checkout", { planId: "pro" })
      const portal = await call(userId, "POST", "/portal")

      expect([checkout.status, await code(checkout)]).toEqual([403, "ROLE_INSUFFICIENT"])
      expect([portal.status, await code(portal)]).toEqual([403, "ROLE_INSUFFICIENT"])
      expect(recorder).toEqual({ checkouts: [], portals: [] })
    })
  }

  it("answers a stranger as if the group did not exist", async () => {
    const { recorder, call } = stack({ customer: "cus_1" })

    const read = await call(STRANGER, "GET", "")
    const checkout = await call(STRANGER, "POST", "/checkout", { planId: "pro" })

    expect([read.status, await code(read)]).toEqual([404, "GROUP_NOT_FOUND"])
    expect([checkout.status, await code(checkout)]).toEqual([404, "GROUP_NOT_FOUND"])
    expect(recorder.checkouts).toEqual([])
  })

  it("opens the owner's checkout for the group with a seat per member, back to its pages, and answers the provider's URL", async () => {
    const { recorder, call } = stack({ customer: "cus_1", members: 3 })

    const response = await call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ url: "https://pay.example/cs_1" })
    expect(recorder.checkouts).toEqual([{
      planId: "pro",
      period: BillingPeriod.Monthly,
      successUrl: `https://app.example.com/groups/${groupId}/billing?checkout=done`,
      cancelUrl: `https://app.example.com/groups/${groupId}/billing`,
      reference: `${groupId}:${OWNER}`,
      quantity: 3,
      customerId: "cus_1",
    }])
  })

  it("starts a group's first checkout with the plan's 14-day trial, and no later one", async () => {
    const first = stack()
    const again = stack({ subscription: { ...PRO, status: BillingStatus.Canceled }, customer: "c" })

    await first.call(OWNER, "POST", "/checkout", { planId: "pro" })
    await again.call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect(first.recorder.checkouts[0].trialDays).toBe(14)
    expect(again.recorder.checkouts[0]).not.toHaveProperty("trialDays")
  })

  it("starts the checkout without a trial when the owner's trial went to another group", async () => {
    const { recorder, call, trials } = stack({ trialGroup: OTHER_GROUP })

    const response = await call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect(response.status).toBe(200)
    expect(recorder.checkouts[0]).not.toHaveProperty("trialDays")
    expect(trials.get(OWNER)).toBe(OTHER_GROUP)
  })

  it("gives the owner's trial to the first group they check out, and again to that group only", async () => {
    const { recorder, call, trials } = stack()

    await call(OWNER, "POST", "/checkout", { planId: "pro" })
    await call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect(trials.get(OWNER)).toBe(groupId)
    expect(recorder.checkouts.map((checkout) => checkout.trialDays)).toEqual([14, 14])
  })

  it("leaves the trial of a member whose checkout is refused unused", async () => {
    const { call, trials } = stack()

    await call(ADMIN, "POST", "/checkout", { planId: "pro" })

    expect(trials.has(ADMIN)).toBe(false)
  })

  it("tells a person whether their trial is used and by which group, used with no group once it was purged, and nothing of trials while billing is off", async () => {
    const fresh = await stack().call(VIEWER, "GET", "/billing/trial")
    const used = await stack({ trialGroup: OTHER_GROUP }).call(OWNER, "GET", "/billing/trial")
    const purged = await stack({ trialGroup: OTHER_GROUP, trialGroupPurged: true }).call(
      OWNER,
      "GET",
      "/billing/trial",
    )
    const off = await stack({ enabled: false, trialGroup: OTHER_GROUP }).call(
      OWNER,
      "GET",
      "/billing/trial",
    )

    expect(await fresh.json()).toEqual({
      trial: { enabled: true, used: false, groupId: null, groupName: null, days: 14 },
    })
    expect(await used.json()).toEqual({
      trial: { enabled: true, used: true, groupId: OTHER_GROUP, groupName: "Family", days: 14 },
    })
    expect(await purged.json()).toEqual({
      trial: { enabled: true, used: true, groupId: null, groupName: null, days: 14 },
    })
    expect(await off.json()).toEqual({
      trial: { enabled: false, used: false, groupId: null, groupName: null, days: 0 },
    })
  })

  it("refuses a person's trial to a request without a session", async () => {
    const response = await stack({ trialGroup: OTHER_GROUP }).call(
      NO_SESSION,
      "GET",
      "/billing/trial",
    )

    expect(response.status).toBe(401)
    expect(await code(response)).toBe("AUTH_REQUIRED")
  })

  it("asks for a card to start a trial unless the setup says a trial needs none", async () => {
    const withCard = stack()
    const withoutCard = stack({ trialRequiresCard: false })

    await withCard.call(OWNER, "POST", "/checkout", { planId: "pro" })
    await withoutCard.call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect(withCard.recorder.checkouts[0]).not.toHaveProperty("trialWithoutPaymentMethod")
    expect(withoutCard.recorder.checkouts[0]).toMatchObject({
      trialDays: 14,
      trialWithoutPaymentMethod: true,
    })
  })

  it("lets checkout take a promotion code only when the setup turns them on", async () => {
    const trial = stack({ promotionCodes: true })
    const returning = stack({ promotionCodes: true, customer: "cus_1" })
    const off = stack()

    await trial.call(OWNER, "POST", "/checkout", { planId: "pro" })
    await returning.call(OWNER, "POST", "/checkout", { planId: "pro" })
    await off.call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect(trial.recorder.checkouts[0]).toMatchObject({ trialDays: 14, allowPromotionCodes: true })
    expect(returning.recorder.checkouts[0]).toMatchObject({
      customerId: "cus_1",
      allowPromotionCodes: true,
    })
    expect(off.recorder.checkouts[0]).not.toHaveProperty("allowPromotionCodes")
  })

  it("has checkout collect tax only when the setup turns it on", async () => {
    const trial = stack({ tax: true })
    const returning = stack({ tax: true, customer: "cus_1" })
    const off = stack()

    await trial.call(OWNER, "POST", "/checkout", { planId: "pro" })
    await returning.call(OWNER, "POST", "/checkout", { planId: "pro" })
    await off.call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect(trial.recorder.checkouts[0]).toMatchObject({ trialDays: 14, automaticTax: true })
    expect(returning.recorder.checkouts[0]).toMatchObject({
      customerId: "cus_1",
      automaticTax: true,
    })
    expect(off.recorder.checkouts[0]).not.toHaveProperty("automaticTax")
  })

  it("tells the owner, and no one else, that the trial ends soon", async () => {
    const trialEnd = new Date("2026-10-03T10:00:00Z")
    const { call } = stack({
      subscription: {
        ...PRO,
        status: BillingStatus.Trialing,
        trialEnd,
        currentPeriodEnd: trialEnd,
      },
    })

    const owner = await (await call(OWNER, "GET", "")).json()
    const admin = await (await call(ADMIN, "GET", "")).json()

    expect(owner.billing).toMatchObject({
      planId: "pro",
      trialEnd: trialEnd.toISOString(),
      notice: { kind: BillingNoticeKind.TrialEnding, at: trialEnd.toISOString(), daysLeft: 2 },
    })
    expect(admin.billing).toMatchObject({ trialEnd: null, notice: null })
  })

  it("refuses a checkout for the free plan or an unknown one", async () => {
    const { recorder, call } = stack()

    const free = await call(OWNER, "POST", "/checkout", { planId: "free" })
    const unknown = await call(OWNER, "POST", "/checkout", { planId: "gold" })

    expect([free.status, await code(free)]).toEqual([400, "UNKNOWN_PLAN"])
    expect([unknown.status, await code(unknown)]).toEqual([400, "UNKNOWN_PLAN"])
    expect(recorder.checkouts).toEqual([])
  })

  it("refuses a group checkout for a plan a person pays for, and opens one for a plan with no subject", async () => {
    const { recorder, call } = stack({ plans: [...TEST_PLANS, TEST_USER_PLAN] })

    const personal = await call(OWNER, "POST", "/checkout", { planId: TEST_USER_PLAN.id })
    const group = await call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect([personal.status, await code(personal)]).toEqual([400, "UNKNOWN_PLAN"])
    expect(group.status).toBe(200)
    expect(recorder.checkouts.map((checkout) => checkout.planId)).toEqual(["pro"])
  })

  it("opens checkout when the group's gift is of a plan a person pays for", async () => {
    const { recorder, call } = stack({
      plans: [...TEST_PLANS, TEST_USER_PLAN],
      gift: { planId: TEST_USER_PLAN.id, endsAt: null, endedAt: null },
    })

    const response = await call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect(response.status).toBe(200)
    expect(recorder.checkouts.length).toBe(1)
  })

  it("refuses a yearly checkout for a plan sold monthly only, and opens none", async () => {
    const { recorder, call } = stack()

    const response = await call(OWNER, "POST", "/checkout", {
      planId: "pro",
      period: BillingPeriod.Yearly,
    })

    expect([response.status, await code(response)]).toEqual([400, "PERIOD_NOT_OFFERED"])
    expect(recorder.checkouts).toEqual([])
  })

  it("refuses a period that is neither monthly nor yearly", async () => {
    const { recorder, call } = stack()

    const response = await call(OWNER, "POST", "/checkout", { planId: "pro", period: 12 })

    expect([response.status, await code(response)]).toEqual([400, "INVALID_REQUEST"])
    expect(recorder.checkouts).toEqual([])
  })

  it("bills the period chosen for a plan with a yearly price, monthly when none is named, and keeps yearly on cancel", async () => {
    const plans = TEST_PLANS.map((plan) => ({ ...plan, yearlyAmount: plan.amount * 10 }))
    const yearly = stack({ plans })
    const monthly = stack({ plans })

    const response = await yearly.call(OWNER, "POST", "/checkout", {
      planId: "pro",
      period: BillingPeriod.Yearly,
    })
    await monthly.call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect(response.status).toBe(200)
    expect(yearly.recorder.checkouts.map((checkout) => checkout.period))
      .toEqual([BillingPeriod.Yearly])
    expect(monthly.recorder.checkouts.map((checkout) => checkout.period))
      .toEqual([BillingPeriod.Monthly])
    expect(yearly.recorder.checkouts[0].cancelUrl)
      .toBe(`https://app.example.com/groups/${groupId}/billing?period=year`)
    expect(monthly.recorder.checkouts[0].cancelUrl)
      .toBe(`https://app.example.com/groups/${groupId}/billing`)
  })

  it("refuses a second checkout while the group pays", async () => {
    const { recorder, call } = stack({ subscription: PRO, customer: "cus_1" })

    const response = await call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect([response.status, await code(response)]).toEqual([409, "ALREADY_SUBSCRIBED"])
    expect(recorder.checkouts).toEqual([])
  })

  for (
    const [name, gift] of [
      ["with no end date", { planId: "pro", endsAt: null, endedAt: null }],
      ["that ends later", { planId: "pro", endsAt: new Date(NOW.getTime() + 1000), endedAt: null }],
    ] as const
  ) {
    it(`refuses checkout while the group has a gift ${name}, and claims no trial`, async () => {
      const { recorder, call, trials } = stack({ gift })

      const response = await call(OWNER, "POST", "/checkout", { planId: "pro" })

      expect([response.status, await code(response)]).toEqual([409, "GIFTED_PLAN"])
      expect(recorder.checkouts).toEqual([])
      expect(trials.size).toBe(0)
    })
  }

  for (
    const [name, gift] of [
      ["has reached its end date", { planId: "pro", endsAt: NOW, endedAt: null }],
      ["was ended by an operator", { planId: "pro", endsAt: null, endedAt: NOW }],
      ["is of a plan no longer sold", { planId: "retired", endsAt: null, endedAt: null }],
    ] as const
  ) {
    it(`opens checkout when the group's gift ${name}`, async () => {
      const { recorder, call } = stack({ gift })

      const response = await call(OWNER, "POST", "/checkout", { planId: "pro" })

      expect(response.status).toBe(200)
      expect(recorder.checkouts.length).toBe(1)
    })
  }

  it("refuses checkout of a gifted group to a non-owner for their role first", async () => {
    const { recorder, call } = stack({ gift: { planId: "pro", endsAt: null, endedAt: null } })

    const response = await call(ADMIN, "POST", "/checkout", { planId: "pro" })

    expect([response.status, await code(response)]).toEqual([403, "ROLE_INSUFFICIENT"])
    expect(recorder.checkouts).toEqual([])
  })

  for (
    const [name, subscription] of [
      ["paused", { ...PRO, status: BillingStatus.Paused }],
      ["incomplete", { ...PRO, status: BillingStatus.Incomplete }],
      ["on a price no plan maps to", { ...PRO, planId: null }],
    ] as const
  ) {
    it(`refuses a second checkout while the group's subscription is ${name}, though it shows as free`, async () => {
      const { recorder, call } = stack({ subscription, customer: "cus_1" })

      const response = await call(OWNER, "POST", "/checkout", { planId: "pro" })

      expect([response.status, await code(response)]).toEqual([409, "ALREADY_SUBSCRIBED"])
      expect(recorder.checkouts).toEqual([])
    })
  }

  it("opens a new checkout once the group's subscription is cancelled", async () => {
    const { recorder, call } = stack({
      subscription: { ...PRO, status: BillingStatus.Canceled },
      customer: "cus_1",
    })

    const response = await call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect(response.status).toBe(200)
    expect(recorder.checkouts).toHaveLength(1)
  })

  it("scopes the client's idempotency key to the group and the owner", async () => {
    const { recorder, call } = stack()

    await call(OWNER, "POST", "/checkout", { planId: "pro" }, { "idempotency-key": "key-1" })

    expect(recorder.checkouts[0].idempotencyKey).toBe(`${groupId}:${OWNER}:key-1`)
  })

  it("tells the owner whether the group has a live subscription and a customer", async () => {
    const paused = stack({ subscription: { ...PRO, status: BillingStatus.Paused }, customer: "c" })
    const lapsed = stack({
      subscription: { ...PRO, status: BillingStatus.Canceled },
      customer: "c",
    })

    const live = await (await paused.call(OWNER, "GET", "")).json()
    const ended = await (await lapsed.call(OWNER, "GET", "")).json()

    expect(live.billing).toMatchObject({ planId: "free", subscribed: true, hasCustomer: true })
    expect(ended.billing).toMatchObject({ planId: "free", subscribed: false, hasCustomer: true })
  })

  it("opens the owner's portal for the group's customer, back to its Billing tab", async () => {
    const { recorder, call } = stack({ subscription: PRO, customer: "cus_1" })

    const response = await call(OWNER, "POST", "/portal")

    expect(await response.json()).toEqual({ url: "https://pay.example/p" })
    expect(recorder.portals).toEqual([{
      customerId: "cus_1",
      returnUrl: `https://app.example.com/groups/${groupId}/billing`,
    }])
  })

  describe("after a transfer of ownership", () => {
    /** The old owner's subscription, cancelled at the end of its period, as a transfer needs it. */
    const ENDING: StoredSubscription = { ...PRO, cancelAtPeriodEnd: true }

    it("opens the new owner's checkout with a new customer and a trial until the old period ends", async () => {
      // A setup that starts trials without a card still asks the new owner for one.
      const { recorder, call } = stack({
        subscription: ENDING,
        handedOver: true,
        trialRequiresCard: false,
        members: 2,
      })

      const response = await call(OWNER, "POST", "/checkout", { planId: "pro" })

      expect(response.status).toBe(200)
      // From 2026-10-01T10:00 to 2026-11-01T00:00 is 30 days and 14 hours: 31 whole days.
      expect(recorder.checkouts).toEqual([{
        planId: "pro",
        period: BillingPeriod.Monthly,
        successUrl: `https://app.example.com/groups/${groupId}/billing?checkout=done`,
        cancelUrl: `https://app.example.com/groups/${groupId}/billing`,
        reference: `${groupId}:${OWNER}`,
        quantity: 2,
        trialDays: 31,
      }])
    })

    it("refuses the new owner's checkout while the old owner's subscription still renews", async () => {
      const { recorder, call } = stack({ subscription: PRO, handedOver: true })

      const response = await call(OWNER, "POST", "/checkout", { planId: "pro" })

      expect([response.status, await code(response)]).toEqual([409, "ALREADY_SUBSCRIBED"])
      expect(recorder.checkouts).toEqual([])
    })

    it("opens a checkout with no trial once the old owner's subscription has ended", async () => {
      const { recorder, call } = stack({
        subscription: { ...ENDING, status: BillingStatus.Canceled },
        handedOver: true,
      })

      await call(OWNER, "POST", "/checkout", { planId: "pro" })

      expect(recorder.checkouts).toHaveLength(1)
      expect(recorder.checkouts[0]).not.toHaveProperty("trialDays")
      expect(recorder.checkouts[0]).not.toHaveProperty("customerId")
    })

    it("shows the new owner the plan, a checkout and no portal, notice or old customer", async () => {
      const { recorder, call } = stack({ subscription: ENDING, handedOver: true })

      const owner = await (await call(OWNER, "GET", "")).json()
      const portal = await call(OWNER, "POST", "/portal")

      expect(owner.billing).toMatchObject({
        planId: "pro",
        subscribed: false,
        hasCustomer: false,
        notice: null,
        handoverTrialDays: 31,
      })
      expect([portal.status, await code(portal)]).toEqual([409, "NO_SUBSCRIPTION"])
      expect(recorder.portals).toEqual([])
    })
  })

  it("refuses the portal of a group that never paid", async () => {
    const { call } = stack()

    const response = await call(OWNER, "POST", "/portal")

    expect([response.status, await code(response)]).toEqual([409, "NO_SUBSCRIPTION"])
  })

  const members = { owner: OWNER, admin: ADMIN, editor: EDITOR, viewer: VIEWER }
  for (const [name, userId] of Object.entries(members)) {
    it(`shows the ${name} the plan and restricts subscription details and seat prices by role`, async () => {
      const subscription = { ...PRO, cancelAtPeriodEnd: true }
      const { call } = stack({ subscription, members: 4 })
      const price = { seats: 4, amount: 900, currency: "EUR", period: BillingPeriod.Monthly }
      const { billing } = await (await call(userId, "GET", "")).json()
      const owner = userId === OWNER
      expect(billing).toMatchObject({
        enabled: true,
        planId: "pro",
        membersUsed: 4,
        canManage: owner,
        status: owner ? BillingStatus.Active : null,
        currentPeriodEnd: owner ? "2026-11-01T00:00:00.000Z" : null,
        cancelAtPeriodEnd: owner,
        seatPrice: owner || userId === ADMIN ? price : null,
      })
    })
  }

  it("shows a past-due group its plan through the seven-day grace period, then the free plan", async () => {
    const pastDue = { ...PRO, status: BillingStatus.PastDue, pastDueSince: NOW }
    const plan = async (now: Date) =>
      (await (await stack({ subscription: pastDue, now }).call(OWNER, "GET", "")).json())
        .billing.planId

    expect(await plan(new Date("2026-10-08T09:59:59.999Z"))).toBe("pro")
    expect(await plan(new Date("2026-10-08T10:00:00Z"))).toBe("free")
  })

  it("gives the owner the group's referral code only while billing and referrals are both on", async () => {
    const code = async (options: { referrals: boolean; enabled: boolean }, userId = OWNER) =>
      (await (await stack(options).call(userId, "GET", "")).json()).billing.referralCode

    expect(await code({ referrals: true, enabled: true })).toBe(`code of ${groupId}`)
    expect(await code({ referrals: false, enabled: true })).toBeNull()
    expect(await code({ referrals: true, enabled: false })).toBeNull()
  })

  it("gives no referral code to a member who cannot manage the group's billing", async () => {
    for (const userId of [ADMIN, EDITOR, VIEWER]) {
      const read = await (await stack({ referrals: true }).call(userId, "GET", "")).json()

      expect({ userId, code: read.billing.referralCode }).toEqual({ userId, code: null })
    }
  })

  it("keeps every group on the free plan when billing is off, and answers checkout with 404", async () => {
    const { call } = stack({ subscription: PRO, enabled: false })

    const read = await (await call(OWNER, "GET", "")).json()
    const checkout = await call(OWNER, "POST", "/checkout", { planId: "pro" })

    expect(read.billing).toEqual({
      enabled: false,
      planId: "free",
      ownerPlanId: null,
      status: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      cancelAt: null,
      trialEnd: null,
      notice: null,
      owned: false,
      canManage: false,
      subscribed: false,
      hasCustomer: false,
      seatPrice: null,
      ...{ founding: false, foundingOffer: null },
      period: null,
      gift: null,
      referralCode: null,
      products: [],
      purchases: [],
      notesUsed: null,
      membersUsed: null,
    })
    expect([checkout.status, await code(checkout)]).toEqual([404, "BILLING_DISABLED"])
  })

  it("refuses a cross-site checkout before it reaches the handler", async () => {
    const { recorder } = stack()
    const app = new Hono<APIContext>()
    app.use("*", async (c, next) => {
      c.set("requestId", "req-billing")
      c.set("auth", buildAuthData({ user: { id: OWNER }, session: { userId: OWNER } }))
      await next()
    })
    app.route(
      "/groups/:groupId/billing",
      createBillingRoute({
        get: () => Promise.reject(new Error("not reached")),
        checkout: () => Promise.reject(new Error("not reached")),
        portal: () => Promise.reject(new Error("not reached")),
        purchase: () => Promise.reject(new Error("not reached")),
        expectedOrigin: "http://local",
      }),
    )
    const response = await app.request(`http://local/groups/${groupId}/billing/checkout`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "sessionIdToken=1:token",
        origin: "https://evil.example",
        "sec-fetch-site": "cross-site",
      },
      body: JSON.stringify({ planId: "pro" }),
    })
    expect([response.status, await code(response)]).toEqual([403, "REQUEST_ORIGIN_INVALID"])
    expect(recorder.checkouts).toEqual([])
  })
})
