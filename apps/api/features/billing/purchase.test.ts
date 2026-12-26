import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { CommandBus } from "@spy4x/platform/cqrs"
import type { BillingProvider, PurchaseCheckoutRequest } from "@spy4x/billing"
import { GroupRole } from "@domain/groups"
import { GUEST_REFUSAL_CODE } from "@domain/identity"
import {
  BillingPeriod,
  BillingPurchaseCommand,
  BillingStatus,
  type Product,
  type StoredGift,
  type StoredSubscription,
} from "@domain/billing"
import { createGuestGate } from "../../cqrs/guest-gate.ts"
import { createSessionGate } from "../../cqrs/session-gate.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import { roles } from "../../_testing/memory-notes.ts"
import { apiError } from "../../_testing/api-error.ts"
import type { APIContext } from "../../_types.ts"
import { createBillingRoute } from "../../routes/billing.ts"
import { createBillingPurchaseHandler } from "./handlers.ts"

/**
 * `POST /groups/:groupId/billing/purchase` over the real handler on a bus with the session gate, as
 * the API wires it. Only the repository and the provider are stand-ins.
 */

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
const OWNER = 1
const ADMIN = 2
const EDITOR = 3
const VIEWER = 4
const STRANGER = 5
const NOW = new Date("2026-10-01T10:00:00Z")
const PRODUCTS: readonly Product[] = [{ id: "credits", amount: 500, currency: "EUR" }]

type Answer = Awaited<ReturnType<Required<BillingProvider>["createPurchaseCheckout"]>>

function stack(
  {
    enabled = true,
    customer = null,
    subscription = null,
    gift = null,
    answer = { ok: true, value: { id: "cs_1", url: "https://pay.example/cs_1" } },
    sellsOnce = true,
    promotionCodes = false,
    tax = false,
    guest = false,
  }: {
    enabled?: boolean
    customer?: string | null
    subscription?: StoredSubscription | null
    gift?: StoredGift | null
    /** What the provider answers a purchase checkout. */
    answer?: Answer
    /** Whether the provider has `createPurchaseCheckout` at all. */
    sellsOnce?: boolean
    promotionCodes?: boolean
    tax?: boolean
    /** The caller is a guest, whom the command bus refuses before the handler. */
    guest?: boolean
  } = {},
) {
  const purchases: PurchaseCheckoutRequest[] = []
  const logged: string[] = []
  const groups = roles({
    [`${groupId}:${OWNER}`]: GroupRole.OWNER,
    [`${groupId}:${ADMIN}`]: GroupRole.ADMIN,
    [`${groupId}:${EDITOR}`]: GroupRole.EDITOR,
    [`${groupId}:${VIEWER}`]: GroupRole.VIEWER,
  })
  const provider: BillingProvider = {
    createCheckout: () => Promise.reject(new Error("not used")),
    createPortalSession: () => Promise.reject(new Error("not used")),
    updateQuantity: () => Promise.reject(new Error("not used")),
    parseEvent: () => Promise.reject(new Error("not used")),
    ...(sellsOnce
      ? {
        createPurchaseCheckout: (request: PurchaseCheckoutRequest) => {
          purchases.push(request)
          return Promise.resolve(answer)
        },
      }
      : {}),
  }
  const commands = new CommandBus()
  commands.use(createSessionGate([]))
  commands.use(createGuestGate({ isGuest: () => Promise.resolve(guest) }))
  commands.register(
    BillingPurchaseCommand,
    createBillingPurchaseHandler({
      billing: {
        claimTrial: () => Promise.reject(new Error("a purchase claims no trial")),
        trialOf: () => Promise.resolve(null),
        get: () => Promise.resolve(subscription),
        lockedRoleOf: (id: string, userId: number) => groups.roleOf(id, userId),
        customerOf: () => Promise.resolve(customer),
        membersOf: () => Promise.resolve(1),
        handedOver: () => Promise.resolve(false),
        giftOf: () => Promise.resolve(gift),
        referralCodeOf: () => Promise.reject(new Error("a purchase reads no referral code")),
      },
      groups,
      provider: enabled ? provider : null,
      webAppUrl: "https://app.example.com",
      log: (message) => logged.push(message),
      graceDays: 7,
      trialRequiresCard: true,
      promotionCodes,
      tax,
      referrals: false,
      countNotes: () => Promise.reject(new Error("no note cap is read here")),
      now: () => NOW,
      products: PRODUCTS,
    }),
  )
  const route = createBillingRoute({
    get: () => Promise.reject(new Error("not used")),
    checkout: () => Promise.reject(new Error("not used")),
    portal: () => Promise.reject(new Error("not used")),
    purchase: (command) => commands.execute(command),
    expectedOrigin: "http://local",
  })
  const app = new Hono<APIContext>()
  let caller = OWNER
  app.use("*", async (c, next) => {
    c.set("requestId", "req-billing")
    c.set(
      "auth",
      buildAuthData({
        user: { id: caller, ...(guest ? { guestSince: new Date("2026-09-01T00:00:00Z") } : {}) },
        session: { userId: caller },
      }),
    )
    await next()
  })
  app.route("/groups/:groupId/billing", route)
  const buy = (userId: number, body: unknown, headers: Record<string, string> = {}) => {
    caller = userId
    return app.request(`http://local/groups/${groupId}/billing/purchase`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "sessionIdToken=1:token",
        origin: "http://local",
        "sec-fetch-site": "same-origin",
        ...headers,
      },
      body: JSON.stringify(body),
    })
  }
  return { purchases, logged, buy }
}

async function code(response: Response): Promise<string> {
  return (await apiError(response)).reason ?? ``
}

describe("buying a product once over REST", () => {
  it("opens the owner's purchase checkout for the group, back to its billing page, and answers the provider's URL", async () => {
    const { purchases, buy } = stack()

    const response = await buy(OWNER, { productId: "credits" })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ url: "https://pay.example/cs_1" })
    expect(purchases).toEqual([{
      productId: "credits",
      quantity: 1,
      successUrl: `https://app.example.com/groups/${groupId}/billing?purchase=done`,
      cancelUrl: `https://app.example.com/groups/${groupId}/billing`,
      reference: groupId,
    }])
  })

  it("bills the group's existing customer and passes the quantity asked for", async () => {
    const { purchases, buy } = stack({ customer: "cus_1" })

    await buy(OWNER, { productId: "credits", quantity: 3 })

    expect(purchases[0]).toMatchObject({ customerId: "cus_1", quantity: 3 })
  })

  it("takes a promotion code and collects tax only when the setup turns them on", async () => {
    const plain = stack()
    const both = stack({ promotionCodes: true, tax: true })

    await plain.buy(OWNER, { productId: "credits" })
    await both.buy(OWNER, { productId: "credits" })

    expect(plain.purchases[0]).not.toHaveProperty("allowPromotionCodes")
    expect(plain.purchases[0]).not.toHaveProperty("automaticTax")
    expect(both.purchases[0]).toMatchObject({ allowPromotionCodes: true, automaticTax: true })
  })

  it("scopes the client's idempotency key to the group and the owner", async () => {
    const { purchases, buy } = stack()

    await buy(OWNER, { productId: "credits" }, { "idempotency-key": "key-1" })

    expect(purchases[0].idempotencyKey).toBe(`${groupId}:${OWNER}:key-1`)
  })

  it("lets a group that pays for a plan, or has one as a gift, still buy", async () => {
    const subscription: StoredSubscription = {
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
    const gift: StoredGift = { planId: "pro", endsAt: null, endedAt: null }

    for (const setup of [stack({ subscription, customer: "cus_1" }), stack({ gift })]) {
      expect((await setup.buy(OWNER, { productId: "credits" })).status).toBe(200)
    }
  })

  for (
    const [name, userId] of [["admin", ADMIN], ["editor", EDITOR], ["viewer", VIEWER]] as const
  ) {
    it(`refuses a purchase to the group's ${name} with 403 and never calls the provider`, async () => {
      const { purchases, buy } = stack()

      const response = await buy(userId, { productId: "credits" })

      expect([response.status, await code(response)]).toEqual([403, "ROLE_INSUFFICIENT"])
      expect(purchases).toEqual([])
    })
  }

  it("answers a stranger as if the group did not exist", async () => {
    const { purchases, buy } = stack()

    const response = await buy(STRANGER, { productId: "credits" })

    expect([response.status, await code(response)]).toEqual([404, "GROUP_NOT_FOUND"])
    expect(purchases).toEqual([])
  })

  it("refuses a guest before the purchase handler runs", async () => {
    const { purchases, buy } = stack({ guest: true })

    const response = await buy(OWNER, { productId: "credits" })

    expect([response.status, await code(response)]).toEqual([403, GUEST_REFUSAL_CODE])
    expect(purchases).toEqual([])
  })

  it("answers 404 while billing is off", async () => {
    const { buy } = stack({ enabled: false })

    const response = await buy(OWNER, { productId: "credits" })

    expect([response.status, await code(response)]).toEqual([404, "BILLING_DISABLED"])
  })

  it("refuses a product the catalog does not sell and never calls the provider", async () => {
    const { purchases, buy } = stack()

    const response = await buy(OWNER, { productId: "gold" })

    expect([response.status, await code(response)]).toEqual([400, "UNKNOWN_PRODUCT"])
    expect(purchases).toEqual([])
  })

  it("refuses a product the provider has no price for, as when its price setting is unset", async () => {
    const { buy } = stack({
      answer: { ok: false, error: { code: "unknown_plan", message: "unknown", status: null } },
    })

    const response = await buy(OWNER, { productId: "credits" })

    expect([response.status, await code(response)]).toEqual([400, "UNKNOWN_PRODUCT"])
  })

  it("answers 502 and logs when the provider fails", async () => {
    const { logged, buy } = stack({
      answer: { ok: false, error: { code: "provider_error", message: "down", status: 500 } },
    })

    const response = await buy(OWNER, { productId: "credits" })

    expect([response.status, await code(response)]).toEqual([502, "PROVIDER_ERROR"])
    expect(logged).toEqual(["error: billing purchase failed"])
  })

  it("answers 502 and logs when the provider sells nothing once", async () => {
    const { logged, buy } = stack({ sellsOnce: false })

    const response = await buy(OWNER, { productId: "credits" })

    expect([response.status, await code(response)]).toEqual([502, "PROVIDER_ERROR"])
    expect(logged).toEqual(["error: billing provider sells no one-time purchase"])
  })

  it("refuses a quantity outside 1 to 100 or not whole, a missing product and a product id over 64 characters", async () => {
    const { purchases, buy } = stack()
    const bodies = [
      { productId: "credits", quantity: 0 },
      { productId: "credits", quantity: 101 },
      { productId: "credits", quantity: 1.5 },
      { quantity: 1 },
      { productId: "x".repeat(65) },
    ]

    for (const body of bodies) {
      const response = await buy(OWNER, body)
      expect([response.status, await code(response)], JSON.stringify(body))
        .toEqual([400, "INVALID_REQUEST"])
    }
    expect(purchases).toEqual([])
  })
})
