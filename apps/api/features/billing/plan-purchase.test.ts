import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { BillingProvider, CheckoutRequest, PurchaseCheckoutRequest } from "@spy4x/billing"
import { GroupRole } from "@domain/groups"
import {
  BillingCheckoutCommand,
  BillingError,
  BillingGetQuery,
  BillingPeriod,
  BillingPurchaseCommand,
  type BillingRepository,
  BillingStatus,
  type Plan,
  type Product,
  type StoredGift,
  type StoredSubscription,
} from "@domain/billing"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../../../libs/domain/billing/test-plans.ts"
import { roles } from "../../_testing/memory-notes.ts"
import {
  type BillingHandlerDependencies,
  createBillingCheckoutHandler,
  createBillingGetHandler,
  createBillingPurchaseHandler,
} from "./handlers.ts"
import { createSeatPriced } from "./config.ts"

/**
 * A plan sold for one payment, through the billing handlers: who may be charged for it, what the
 * billing read offers and what an owner is told. Only the repository and provider are stand-ins.
 */

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
const OWNER = 1
const NOW = new Date("2026-10-01T10:00:00Z")
const RAISE = new Date("2027-01-11T00:00:00Z")
const LAUNCH: Product = {
  id: "plan_launch",
  amount: 9900,
  currency: "EUR",
  grantsPlan: "pro",
  availableUntil: RAISE,
}
const REGULAR: Product = {
  id: "plan_regular",
  amount: 14900,
  currency: "EUR",
  grantsPlan: "pro",
  availableFrom: RAISE,
}
const CATALOG: readonly Product[] = [
  { id: "credits", amount: 500, currency: "EUR" },
  LAUNCH,
  REGULAR,
]
const subscription = (planId: string, status = BillingStatus.Active): StoredSubscription => ({
  groupId,
  providerSubscriptionId: "sub_1",
  planId,
  status,
  currentPeriodEnd: new Date("2026-11-01T00:00:00Z"),
  cancelAtPeriodEnd: false,
  cancelAt: null,
  pastDueSince: null,
  trialEnd: null,
  quantity: 1,
  everActive: true,
  period: BillingPeriod.Monthly,
})
/** A catalog with a plan above Pro, billed per group. */
const TIERS: readonly Plan[] = [
  ...TEST_PLANS,
  { ...TEST_PRO_PLAN, id: "business" },
]

function stack(
  {
    bought = [],
    gift = null,
    current = null,
    now = NOW,
    plans,
    promotionCodes = false,
    handedOver = false,
    role = GroupRole.OWNER,
  }: {
    handedOver?: boolean
    role?: GroupRole
    bought?: string[]
    gift?: StoredGift | null
    current?: StoredSubscription | null
    now?: Date
    plans?: readonly Plan[]
    promotionCodes?: boolean
  } = {},
) {
  const purchases: PurchaseCheckoutRequest[] = []
  const checkouts: CheckoutRequest[] = []
  const logged: string[] = []
  const groups = roles({ [`${groupId}:${OWNER}`]: role })
  const billing: Partial<BillingRepository> = {
    claimTrial: () => Promise.resolve(false),
    trialOf: () => Promise.resolve(null),
    get: () => Promise.resolve(current),
    lockedRoleOf: (id: string, userId: number) => groups.roleOf(id, userId),
    customerOf: () => Promise.resolve(current ? "cus_1" : null),
    membersOf: () => Promise.resolve(1),
    handedOver: () => Promise.resolve(handedOver),
    giftOf: () => Promise.resolve(gift),
    purchasesOf: () => Promise.resolve([]),
    purchasedProductsOf: () => Promise.resolve(bought),
    subscriptionPaidAtOf: () => Promise.resolve(null),
    withdrawalsOf: () => Promise.resolve([]),
    withdrawnContractsOf: () => Promise.resolve([]),
    ownerSubscriptionOf: () => Promise.resolve(null),
  }
  const provider = {
    createCheckout: (request: CheckoutRequest) => {
      checkouts.push(request)
      return Promise.resolve({ ok: true, value: { id: "cs_0", url: "https://pay.example/0" } })
    },
    createPurchaseCheckout: (request: PurchaseCheckoutRequest) => {
      purchases.push(request)
      return Promise.resolve({ ok: true, value: { id: "cs_1", url: "https://pay.example/1" } })
    },
  } as unknown as BillingProvider
  const dependencies = {
    founding: {
      offerFor: () => Promise.resolve({ places: 1, remaining: 1 }),
      reserve: () => Promise.resolve({ id: groupId, deadline: RAISE }),
      recordCheckout: () => Promise.resolve(true),
      release: () => Promise.reject(new Error("unexpected release")),
      counts: () => Promise.reject(new Error("unexpected count")),
    },
    billing: billing as BillingRepository,
    groups,
    provider,
    webAppUrl: "https://app.example.com",
    log: (message: string) => logged.push(message),
    graceDays: 7,
    trialRequiresCard: true,
    promotionCodes,
    tax: false,
    referrals: false,
    countNotes: () => Promise.resolve(0),
    now: () => now,
    plans,
    products: CATALOG,
    catalog: CATALOG,
  } as BillingHandlerDependencies
  const actor = { userId: OWNER } as BillingGetQuery["data"]["actor"]
  const refusal = async (run: Promise<unknown>): Promise<string | null> => {
    try {
      await run
      return null
    } catch (error) {
      if (error instanceof BillingError) return error.code
      throw error
    }
  }
  return {
    purchases,
    checkouts,
    logged,
    billing: billing as BillingRepository,
    buy: (productId: string, quantity = 1) =>
      refusal(
        createBillingPurchaseHandler(dependencies)(
          new BillingPurchaseCommand({ groupId, productId, quantity, actor }),
        ),
      ),
    subscribe: (planId = "pro") =>
      refusal(
        createBillingCheckoutHandler(dependencies)(
          new BillingCheckoutCommand({
            groupId,
            planId,
            period: BillingPeriod.Monthly,
            actor,
          }),
        ),
      ),
    read: async () =>
      (await createBillingGetHandler(dependencies)(new BillingGetQuery({ groupId, actor })))
        .billing,
  }
}

describe("the founding rate is shown only to someone who can check out", () => {
  const plans = TEST_PLANS.map((plan) =>
    plan.id === "pro" ? { ...plan, founding: { places: 1, amount: 1, yearlyAmount: null } } : plan
  )
  const current = subscription("pro")
  const gift = { planId: "pro", endsAt: null, endedAt: null }
  for (
    const [reason, options] of Object.entries({
      gift: { gift },
      owned: { bought: ["plan_launch"] },
      viewer: { role: GroupRole.VIEWER },
      subscribed: { current },
      renewing: { current, handedOver: true },
    })
  ) {
    it(`does not offer a blocked checkout (${reason})`, async () => {
      const { read, subscribe, checkouts } = stack({ plans, ...options })
      expect((await read()).foundingOffer).toBeNull()
      expect(await subscribe()).not.toBeNull()
      expect(checkouts).toEqual([])
    })
  }
  for (
    const [reason, options] of Object.entries({
      expired: { gift: { ...gift, endsAt: NOW } },
      handover: { current: { ...current, cancelAtPeriodEnd: true }, handedOver: true },
    })
  ) {
    it(`shows an available checkout (${reason})`, async () => {
      const { read, subscribe, checkouts } = stack({ plans, ...options })
      expect((await read()).foundingOffer).toEqual({ places: 1, remaining: 1 })
      expect(await subscribe()).toBeNull()
      expect(checkouts[0].offer).toBe("founding")
    })
  }
})

describe("a plan sold for one payment", () => {
  it("opens one checkout for one unit", async () => {
    const { buy, purchases } = stack()

    expect(await buy("plan_launch", 2)).toBe("SINGLE_PURCHASE")
    expect(await buy("plan_launch")).toBeNull()
    expect(purchases.map(({ quantity }) => quantity)).toEqual([1])
  })

  it("marks the return address of a plan's checkout, so the app waits for the plan", async () => {
    const { buy, purchases } = stack()

    await buy("plan_launch")

    expect(purchases[0].successUrl).toContain("?purchase=done&for=plan&plan=pro")
  })

  it("charges a price only inside its window, by the server's clock", async () => {
    const last = stack({ now: new Date(RAISE.getTime() - 1) })
    const after = stack({ now: RAISE })

    expect(await last.buy("plan_regular")).toBe("PRODUCT_NOT_ON_SALE")
    expect(await last.buy("plan_launch")).toBeNull()
    expect(await after.buy("plan_launch")).toBe("PRODUCT_NOT_ON_SALE")
    expect(await after.buy("plan_regular")).toBeNull()
  })

  it("never charges a group that owns the plan, at either price or by subscription", async () => {
    const owner = stack({ bought: ["plan_launch"], now: RAISE })

    expect(await owner.buy("plan_regular")).toBe("PLAN_OWNED")
    expect(await owner.subscribe()).toBe("PLAN_OWNED")
    expect([owner.purchases, owner.checkouts]).toEqual([[], []])
    expect(await owner.buy("credits")).toBeNull()
  })

  it("never charges a group that has the plan as a gift", async () => {
    const gifted = stack({ gift: { planId: "pro", endsAt: null, endedAt: null } })

    expect(await gifted.buy("plan_launch")).toBe("GIFTED_PLAN")
    expect(gifted.purchases).toEqual([])
  })

  it("sells to a subscriber, but no plan below the one subscribed to", async () => {
    expect(await stack({ current: subscription("pro") }).buy("plan_launch")).toBeNull()
    const higher = stack({ current: subscription("business"), plans: TIERS })

    expect(await higher.buy("plan_launch")).toBe("ALREADY_SUBSCRIBED")
    expect((await higher.read()).products.map(({ id }) => id)).toEqual(["credits"])
  })

  it("offers the price on sale with the price that follows it, and no offer to an owner", async () => {
    const free = await stack().read()
    const shop = stack({ bought: ["plan_launch"], now: RAISE })
    shop.billing.purchasesOf = () =>
      Promise.resolve([{
        id: groupId,
        productId: "plan_launch",
        quantity: 1,
        amount: 9900,
        currency: "EUR",
        purchasedAt: RAISE.toISOString(),
        refundedAt: null,
      }])
    const owner = await shop.read()
    expect(owner.purchases[0]).toMatchObject({ grantsPlan: "pro" })

    expect(free.products).toEqual([
      { id: "credits", amount: 500, currency: "EUR" },
      {
        id: "plan_launch",
        amount: 9900,
        currency: "EUR",
        grantsPlan: "pro",
        availableUntil: RAISE.toISOString(),
        then: { amount: 14900, currency: "EUR" },
      },
    ])
    expect([free.owned, free.planId]).toEqual([false, "free"])
    expect([owner.owned, owner.planId]).toEqual([true, "pro"])
    expect(owner.products.map(({ id }) => id)).toEqual(["credits"])
  })

  it("logs a purchase of a product the catalog no longer names, and grants nothing", async () => {
    const stale = stack({ bought: ["plan_removed"] })

    expect((await stale.read()).planId).toBe("free")
    expect(stale.logged.join()).toContain("no longer names")
  })

  it("sells a subscription to a higher plan than the one owned, and bills its members", async () => {
    const owner = stack({ bought: ["plan_launch"], plans: TIERS })
    expect(await owner.subscribe("business")).toBeNull()

    const perMember = TIERS.map((plan) => plan.id === "free" ? plan : { ...plan, perSeat: true })
    const paying = stack({ bought: ["plan_launch"], current: subscription("business") })
    const priced = createSeatPriced(
      paying.billing,
      () => Promise.resolve(GroupRole.OWNER),
      true,
      perMember,
      CATALOG,
    )
    expect(await priced(groupId, OWNER)).toBe(true)
  })

  it("takes no promotion code on a checkout that sells a plan", async () => {
    const shop = stack({ promotionCodes: true })
    await shop.buy("plan_launch")
    await shop.buy("credits")

    expect(shop.purchases.map((request) => request.allowPromotionCodes)).toEqual([undefined, true])
  })

  it("asks an owner for no price per member when inviting", async () => {
    const perMember = TEST_PLANS.map((plan) =>
      plan.id === "pro" ? { ...plan, perSeat: true } : plan
    )
    const priced = (bought: string[]) =>
      createSeatPriced(
        stack({ bought, current: subscription("pro") }).billing,
        () => Promise.resolve(GroupRole.OWNER),
        true,
        perMember,
        CATALOG,
      )(groupId, OWNER)

    expect(await priced([])).toBe(true)
    expect(await priced(["plan_launch"])).toBe(false)
  })
})
