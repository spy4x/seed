import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createEnvReader } from "@spy4x/server/config"
import { GroupRole } from "@domain/groups"
import {
  BillingGetQuery,
  BillingPeriod,
  BillingStatus,
  type StoredGift,
  type StoredSubscription,
} from "@domain/billing"
import { readBillingSetup } from "@server/billing/setup.ts"
import { billingSettingsOf, createPlanOf, createSeatPriced, referralsOn } from "./config.ts"
import { createBillingGetHandler } from "./handlers.ts"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../../../libs/domain/billing/test-plans.ts"

describe("billing configuration", () => {
  it("hands the billing handlers the trial card setting the setup read", () => {
    const settings = (value: string) =>
      billingSettingsOf(
        readBillingSetup(createEnvReader({ BILLING_TRIAL_REQUIRES_CARD: value }), "dev", {
          webhooks: true,
        }),
      )

    expect(settings("false").trialRequiresCard).toBe(false)
    expect(settings("true").trialRequiresCard).toBe(true)
  })

  it("hands the billing handlers the promotion code setting the setup read", () => {
    const settings = (value: string) =>
      billingSettingsOf(
        readBillingSetup(createEnvReader({ BILLING_PROMOTION_CODES: value }), "dev", {
          webhooks: true,
        }),
      )

    expect(settings("false").promotionCodes).toBe(false)
    expect(settings("true").promotionCodes).toBe(true)
  })

  it("hands the billing handlers the referral setting the setup read", () => {
    const settings = (value: string) =>
      billingSettingsOf(
        readBillingSetup(createEnvReader({ BILLING_REFERRALS: value }), "dev", {
          webhooks: true,
        }),
      )

    expect(settings("false").referrals).toBe(false)
    expect(settings("true").referrals).toBe(true)
  })

  it("records sign-ups through referral links only while billing and the setting are both on", () => {
    const on = (env: Record<string, string>) =>
      referralsOn(readBillingSetup(createEnvReader(env), "dev", { webhooks: true }))

    expect(on({ BILLING_PROVIDER: "fake", BILLING_REFERRALS: "true" })).toBe(true)
    expect(on({ BILLING_PROVIDER: "fake", BILLING_REFERRALS: "false" })).toBe(false)
    expect(on({ BILLING_PROVIDER: "off", BILLING_REFERRALS: "true" })).toBe(false)
  })

  it("hands the billing handlers the tax setting the setup read", () => {
    const settings = (value: string) =>
      billingSettingsOf(
        readBillingSetup(createEnvReader({ BILLING_TAX: value }), "dev", { webhooks: true }),
      )

    expect(settings("false").tax).toBe(false)
    expect(settings("true").tax).toBe(true)
  })

  it("passes the products with a provider price on to the handlers", () => {
    const products = [{ id: "credits", amount: 500, currency: "EUR" }]
    const setup = readBillingSetup(createEnvReader({}), "dev", { webhooks: true })

    expect(billingSettingsOf({ ...setup, products }).products).toEqual(products)
  })

  describe("the API's plan clock, as the command bus and the billing read are wired", () => {
    const DAY = 24 * 60 * 60 * 1000
    const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
    /** A Pro subscription whose first payment failed `days` days before the system clock's now. */
    const pastDue = (days: number, gift: StoredGift | null = null) => ({
      ownerSubscriptionOf: () => Promise.resolve(null),
      giftOf: () => Promise.resolve(gift),
      purchasedProductsOf: () => Promise.resolve([]),
      get: () =>
        Promise.resolve<StoredSubscription>({
          groupId,
          providerSubscriptionId: "sub_1",
          planId: "pro",
          status: BillingStatus.PastDue,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          cancelAt: null,
          pastDueSince: new Date(Date.now() - days * DAY),
          trialEnd: null,
          quantity: 1,
          everActive: true,
          period: BillingPeriod.Monthly,
        }),
    })
    const setup = (graceDays?: string) =>
      readBillingSetup(
        createEnvReader(graceDays === undefined ? {} : { BILLING_GRACE_DAYS: graceDays }),
        "dev",
        { webhooks: true },
      )
    const billingRead = async (
      days: number,
      graceDays?: string,
      gift: StoredGift | null = null,
    ) => {
      const configured = setup(graceDays)
      const handler = createBillingGetHandler({
        billing: {
          ...pastDue(days, gift),
          lockedRoleOf: () => Promise.resolve(null),
          customerOf: () => Promise.resolve("cus_1"),
          membersOf: () => Promise.resolve(1),
          handedOver: () => Promise.resolve(false),
          claimTrial: () => Promise.resolve(true),
          referralCodeOf: () => Promise.reject(new Error("referrals are off")),
          trialOf: () => Promise.resolve(null),
          purchasesOf: () => Promise.resolve([]),
          purchasedProductsOf: () => Promise.resolve([]),
        },
        groups: { roleOf: () => Promise.resolve(GroupRole.OWNER) },
        provider: configured.provider,
        webAppUrl: "https://app.example.com",
        log: () => {},
        countNotes: () => Promise.resolve(0),
        ...billingSettingsOf(configured),
      })
      const actor = { userId: 1 } as BillingGetQuery["data"]["actor"]
      return (await handler(new BillingGetQuery({ actor, groupId }))).billing.planId
    }

    it("gives the plan check the free plan for a group past due for eight days", async () => {
      expect(await createPlanOf(pastDue(8), setup())(groupId)).toBe("free")
      expect(await createPlanOf(pastDue(1), setup())(groupId)).toBe("pro")
    })

    it("gives the plan check the grace period the setup read", async () => {
      expect(await createPlanOf(pastDue(8), setup("10"))(groupId)).toBe("pro")
    })

    it("gives the plan check a plan only the catalog it is given sells, which is PLANS unless a test passes its own", async () => {
      const billing = pastDue(1)
      const onTeam = {
        ...billing,
        get: () => billing.get().then((s) => ({ ...s, planId: "team" })),
      }
      const plans = [...TEST_PLANS, { ...TEST_PRO_PLAN, id: "team" }]
      expect(await createPlanOf(onTeam, setup())(groupId)).toBe("free")
      expect(await createPlanOf(onTeam, setup(), plans)(groupId)).toBe("team")
    })

    it("shows the billing read the free plan for a group past due for eight days", async () => {
      expect(await billingRead(8)).toBe("free")
      expect(await billingRead(1)).toBe("pro")
      expect(await billingRead(8, "10")).toBe("pro")
    })

    it("gives the plan check and the billing read the gift's plan only while the gift lasts", async () => {
      const gift = (endsInMs: number): StoredGift => ({
        planId: "pro",
        endsAt: new Date(Date.now() + endsInMs),
        endedAt: null,
      })
      expect(await createPlanOf(pastDue(8, gift(DAY)), setup())(groupId)).toBe("pro")
      expect(await billingRead(8, undefined, gift(DAY))).toBe("pro")
      expect(await createPlanOf(pastDue(8, gift(-DAY)), setup())(groupId)).toBe("free")
      expect(await billingRead(8, undefined, gift(-DAY))).toBe("free")
    })
  })

  describe("the price confirmation a new invitation needs", () => {
    const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
    const subscription = (planId: string, status: BillingStatus): StoredSubscription => ({
      groupId,
      providerSubscriptionId: "sub_1",
      planId,
      status,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      cancelAt: null,
      pastDueSince: null,
      trialEnd: null,
      quantity: 2,
      everActive: true,
      period: BillingPeriod.Monthly,
    })
    const seatPriced = (
      stored: StoredSubscription | null,
      role: GroupRole | null,
      enabled = true,
    ) =>
      createSeatPriced(
        { get: () => Promise.resolve(stored), purchasedProductsOf: () => Promise.resolve([]) },
        () => Promise.resolve(role),
        enabled,
        TEST_PLANS,
      )(groupId, 1)

    it("asks the owner and an admin of a group on a live per-member plan", async () => {
      const pro = subscription("pro", BillingStatus.Active)
      expect(await seatPriced(pro, GroupRole.OWNER)).toBe(true)
      expect(await seatPriced(pro, GroupRole.ADMIN)).toBe(true)
      expect(await seatPriced(subscription("pro", BillingStatus.PastDue), GroupRole.OWNER))
        .toBe(true)
    })

    it("asks nobody when billing is off, the group pays nothing or the plan is canceled", async () => {
      const pro = subscription("pro", BillingStatus.Active)
      expect(await seatPriced(pro, GroupRole.OWNER, false)).toBe(false)
      expect(await seatPriced(null, GroupRole.OWNER)).toBe(false)
      expect(await seatPriced(subscription("pro", BillingStatus.Canceled), GroupRole.OWNER))
        .toBe(false)
    })

    it("tells a viewer, an editor or a stranger nothing of the group's bill", async () => {
      const pro = subscription("pro", BillingStatus.Active)
      expect(await seatPriced(pro, GroupRole.EDITOR)).toBe(false)
      expect(await seatPriced(pro, GroupRole.VIEWER)).toBe(false)
      expect(await seatPriced(pro, null)).toBe(false)
    })
  })
})
