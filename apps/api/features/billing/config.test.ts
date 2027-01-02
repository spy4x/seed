import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createEnvReader } from "@spy4x/server/config"
import { GroupRole } from "@domain/groups"
import {
  BillingGetQuery,
  BillingPeriod,
  BillingStatus,
  FREE_PLAN_ID,
  type Plan,
  PlanSubject,
  type StoredGift,
  type StoredPersonalSubscription,
  type StoredSubscription,
  UNLIMITED,
} from "@domain/billing"
import { readBillingSetup } from "@server/billing/setup.ts"
import {
  billingSettingsOf,
  createAdminFileCaps,
  createAttachmentPlansOf,
  createGroupPlanOf,
  createInvitationPlanOf,
  createPlanOf,
  createSeatPriced,
  referralsOn,
} from "./config.ts"
import { createBillingGetHandler } from "./handlers.ts"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_PRO_PLAN,
  TEST_USER_PLAN,
  testLimits,
} from "../../../../libs/domain/billing/test-plans.ts"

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
          subscriptionPaidAtOf: () => Promise.resolve(null),
          withdrawalsOf: () => Promise.resolve([]),
          withdrawnContractsOf: () => Promise.resolve([]),
          recordWithdrawal: () => Promise.reject(new Error("not used")),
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
      expect(await createPlanOf(pastDue(8), setup())(groupId)).toEqual({
        planId: "free",
        ownerPlanId: null,
      })
      expect(await createPlanOf(pastDue(1), setup())(groupId)).toEqual({
        planId: "pro",
        ownerPlanId: null,
      })
    })

    it("gives the plan check the grace period the setup read", async () => {
      expect(await createPlanOf(pastDue(8), setup("10"))(groupId)).toEqual({
        planId: "pro",
        ownerPlanId: null,
      })
    })

    it("gives the plan check a plan only the catalog it is given sells, which is PLANS unless a test passes its own", async () => {
      const billing = pastDue(1)
      const onTeam = {
        ...billing,
        get: () => billing.get().then((s) => ({ ...s, planId: "team" })),
      }
      const plans = [...TEST_PLANS, { ...TEST_PRO_PLAN, id: "team" }]
      expect(await createPlanOf(onTeam, setup())(groupId)).toEqual({
        planId: "free",
        ownerPlanId: null,
      })
      expect(await createPlanOf(onTeam, setup(), plans)(groupId)).toEqual({
        planId: "team",
        ownerPlanId: null,
      })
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
      expect(await createPlanOf(pastDue(8, gift(DAY)), setup())(groupId)).toEqual({
        planId: "pro",
        ownerPlanId: null,
      })
      expect(await billingRead(8, undefined, gift(DAY))).toBe("pro")
      expect(await createPlanOf(pastDue(8, gift(-DAY)), setup())(groupId)).toEqual({
        planId: "free",
        ownerPlanId: null,
      })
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

  describe("owner's personal plan wiring", () => {
    const DAY = 24 * 60 * 60 * 1000
    const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
    const groupPlan: Plan = {
      ...TEST_FREE_PLAN,
      entitlements: {
        features: { memberRoles: false },
        limits: testLimits(null, { maxMembers: 2, maxAttachments: 50, storageBytes: 100 }),
      },
      attachments: { maxFileBytes: 500, maxPerRecord: 2 },
    }
    const ownerPlan: Plan = {
      ...TEST_USER_PLAN,
      id: "owner-lift",
      subject: PlanSubject.User,
      entitlements: {
        features: { memberRoles: true },
        limits: testLimits(null, { maxMembers: 10, maxAttachments: 5, storageBytes: 1000 }),
      },
      attachments: { maxFileBytes: 100, maxPerRecord: 10 },
    }
    const catalog = [groupPlan, TEST_PRO_PLAN, ownerPlan]
    const billingOf = (
      personal: Partial<StoredPersonalSubscription> | null,
      group: Partial<StoredSubscription> | null = null,
    ) => ({
      get: () =>
        Promise.resolve<StoredSubscription | null>(
          group === null ? null : {
            groupId,
            providerSubscriptionId: "sub_g",
            planId: FREE_PLAN_ID,
            status: BillingStatus.Active,
            currentPeriodEnd: new Date(Date.now() + 30 * DAY),
            cancelAtPeriodEnd: false,
            cancelAt: null,
            pastDueSince: null,
            trialEnd: null,
            quantity: 1,
            everActive: true,
            period: BillingPeriod.Monthly,
            ...group,
          },
        ),
      giftOf: () => Promise.resolve(null),
      purchasedProductsOf: () => Promise.resolve([]),
      ownerSubscriptionOf: () =>
        Promise.resolve<StoredPersonalSubscription | null>(
          personal === null ? null : {
            providerSubscriptionId: "sub_u",
            planId: ownerPlan.id,
            status: BillingStatus.Active,
            currentPeriodEnd: new Date(Date.now() + 30 * DAY),
            cancelAtPeriodEnd: false,
            cancelAt: null,
            pastDueSince: null,
            trialEnd: null,
            quantity: 1,
            everActive: true,
            period: BillingPeriod.Monthly,
            ...personal,
          },
        ),
    })
    const on = readBillingSetup(createEnvReader({ BILLING_PROVIDER: "fake" }), "dev", {
      webhooks: true,
    })
    const off = readBillingSetup(createEnvReader({ BILLING_PROVIDER: "off" }), "dev", {
      webhooks: true,
    })

    it("resolves live owner personal plans and ignores inactive or group-subject ones", async () => {
      expect(await createPlanOf(billingOf({}), on, catalog)(groupId)).toEqual({
        planId: FREE_PLAN_ID,
        ownerPlanId: ownerPlan.id,
      })
      for (
        const inactive of [
          { status: BillingStatus.Canceled },
          { status: BillingStatus.PastDue, pastDueSince: new Date(Date.now() - 8 * DAY) },
          { currentPeriodEnd: new Date(Date.now() - DAY), cancelAtPeriodEnd: true },
          { planId: TEST_PRO_PLAN.id },
        ]
      ) {
        expect(await createPlanOf(billingOf(inactive), on, catalog)(groupId)).toEqual({
          planId: FREE_PLAN_ID,
          ownerPlanId: null,
        })
      }
    })

    it("lifts invitations with the owner's personal plan and skips billing when off", async () => {
      const lifted = await createInvitationPlanOf(billingOf({}), on, catalog)(groupId)
      expect(lifted).toEqual({ maxMembers: 10, memberRoles: true })

      let reads = 0
      const spy = {
        ...billingOf({}),
        get: () => {
          reads++
          return Promise.reject(new Error("billing is off"))
        },
        giftOf: () => {
          reads++
          return Promise.reject(new Error("billing is off"))
        },
        purchasedProductsOf: () => {
          reads++
          return Promise.reject(new Error("billing is off"))
        },
        ownerSubscriptionOf: () => {
          reads++
          return Promise.reject(new Error("billing is off"))
        },
      }
      expect(await createInvitationPlanOf(spy, off, catalog)(groupId)).toEqual({
        maxMembers: null,
        memberRoles: true,
      })
      expect(reads).toBe(0)
    })

    it("combines attachment limits and file rules across both plans and keeps Free rules when off", async () => {
      const lifted = await createAttachmentPlansOf(billingOf({}), on, catalog)(groupId)
      expect(lifted.limits).toMatchObject({ maxAttachments: 50, storageBytes: 1000 })
      expect(lifted.rules).toEqual({ maxFileBytes: 500, maxPerRecord: 10 })

      let reads = 0
      const spy = {
        ...billingOf({}),
        get: () => (reads++, Promise.reject(new Error("billing is off"))),
        giftOf: () => (reads++, Promise.reject(new Error("billing is off"))),
        purchasedProductsOf: () => (reads++, Promise.reject(new Error("billing is off"))),
        ownerSubscriptionOf: () => (reads++, Promise.reject(new Error("billing is off"))),
      }
      expect(await createAttachmentPlansOf(spy, off, catalog)(groupId)).toEqual({
        limits: UNLIMITED.limits,
        rules: groupPlan.attachments,
      })
      expect(reads).toBe(0)
    })

    it("combines admin file caps across both plans and returns uncapped when off", async () => {
      expect(await createAdminFileCaps(billingOf({}), on, catalog)(groupId)).toEqual({
        maxFiles: 50,
        maxBytes: 1000,
      })

      let reads = 0
      const spy = {
        ...billingOf({}),
        get: () => (reads++, Promise.reject(new Error("billing is off"))),
        giftOf: () => (reads++, Promise.reject(new Error("billing is off"))),
        purchasedProductsOf: () => (reads++, Promise.reject(new Error("billing is off"))),
        ownerSubscriptionOf: () => (reads++, Promise.reject(new Error("billing is off"))),
      }
      expect(await createAdminFileCaps(spy, off, catalog)(groupId)).toEqual({
        maxFiles: null,
        maxBytes: null,
      })
      expect(reads).toBe(0)
    })

    it("ignores the owner's personal plan for group payment identity and seat pricing", async () => {
      const billing = billingOf({})
      expect(await createGroupPlanOf(billing, on, catalog)(groupId)).toBe(FREE_PLAN_ID)
      expect(
        await createSeatPriced(billing, () => Promise.resolve(GroupRole.OWNER), true, catalog)(
          groupId,
          1,
        ),
      ).toBe(false)
    })
  })
})
