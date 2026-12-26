import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { CommandBus } from "@spy4x/platform/cqrs"
import type { BillingProvider, CheckoutRequest, PortalRequest } from "@spy4x/billing"
import {
  BillingPeriod,
  BillingStatus,
  PersonalBillingCheckoutCommand,
  PersonalBillingPortalCommand,
  type Plan,
  type StoredPersonalSubscription,
} from "@domain/billing"
import { TEST_PLANS, TEST_USER_PLAN } from "../../../../libs/domain/billing/test-plans.ts"
import { createSessionGate } from "../../cqrs/session-gate.ts"
import { apiError } from "../../_testing/api-error.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import type { APIContext } from "../../_types.ts"
import { createPersonalBillingRoute } from "../../routes/billing.ts"
import {
  createPersonalBillingCheckoutHandler,
  createPersonalBillingPortalHandler,
} from "./personal-handlers.ts"

/**
 * The personal billing route over the real handlers on a bus with the session gate, as the API
 * wires them. Only the repository and the provider are stand-ins.
 */

const ANNA = 1
const BEN = 2
/** A caller with no session at all. */
const NO_SESSION = 0

const ACTIVE: StoredPersonalSubscription = {
  providerSubscriptionId: "sub_1",
  planId: TEST_USER_PLAN.id,
  status: BillingStatus.Active,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  pastDueSince: null,
  trialEnd: null,
  quantity: 1,
  period: BillingPeriod.Monthly,
  everActive: true,
}

function stack(
  {
    subscriptions = {},
    customers = {},
    trialGone = false,
    enabled = true,
    providerFails = false,
    trialRequiresCard = true,
    promotionCodes = false,
    tax = false,
    plans = [...TEST_PLANS, TEST_USER_PLAN],
  }: {
    /** Each person's own subscription and customer, by user id. */
    subscriptions?: Record<number, StoredPersonalSubscription>
    customers?: Record<number, string>
    /** The person's one trial went to a group. */
    trialGone?: boolean
    enabled?: boolean
    providerFails?: boolean
    trialRequiresCard?: boolean
    promotionCodes?: boolean
    tax?: boolean
    plans?: readonly Plan[]
  } = {},
) {
  const checkouts: CheckoutRequest[] = []
  const portals: PortalRequest[] = []
  const trialClaims: number[] = []
  const failure = {
    ok: false,
    error: { code: "provider_error", status: 500, message: "down" },
  } as const
  const provider: BillingProvider = {
    createCheckout(request) {
      checkouts.push(request)
      return Promise.resolve(
        providerFails ? failure : { ok: true, value: { id: "cs_1", url: "https://pay.example/c" } },
      )
    },
    createPortalSession(request) {
      portals.push(request)
      return Promise.resolve(
        providerFails
          ? failure
          : { ok: true, value: { id: "bps_1", url: "https://pay.example/p" } },
      )
    },
    updateQuantity: () => Promise.reject(new Error("not used")),
    parseEvent: () => Promise.reject(new Error("not used")),
  }
  const dependencies = {
    billing: {
      get: (userId: number) => Promise.resolve(subscriptions[userId] ?? null),
      customerOf: (userId: number) => Promise.resolve(customers[userId] ?? null),
      claimTrial: (userId: number) => {
        trialClaims.push(userId)
        return Promise.resolve(!trialGone)
      },
    },
    provider: enabled ? provider : null,
    webAppUrl: "https://app.example.com",
    log: () => {},
    trialRequiresCard,
    promotionCodes,
    tax,
    plans,
  }
  const commands = new CommandBus()
  commands.use(createSessionGate([]))
  commands.register(
    PersonalBillingCheckoutCommand,
    createPersonalBillingCheckoutHandler(dependencies),
  )
  commands.register(PersonalBillingPortalCommand, createPersonalBillingPortalHandler(dependencies))
  const post = (
    userId: number,
    path: "/checkout" | "/portal",
    body: unknown = {},
    headers: Record<string, string> = {},
  ) => {
    const app = new Hono<APIContext>()
    app.use("*", async (c, next) => {
      c.set("requestId", "req-personal-billing")
      if (userId !== NO_SESSION) {
        c.set("auth", buildAuthData({ user: { id: userId }, session: { userId } }))
      }
      await next()
    })
    app.route(
      "/billing/personal",
      createPersonalBillingRoute({
        checkout: (command) => commands.execute(command),
        portal: (command) => commands.execute(command),
        expectedOrigin: "http://local",
      }),
    )
    return app.request(`http://local/billing/personal${path}`, {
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
  return { checkouts, portals, trialClaims, post }
}

const PERSONAL = { planId: TEST_USER_PLAN.id }

async function refusal(response: Response): Promise<[number, string | undefined]> {
  return [response.status, (await apiError(response)).reason]
}

describe("a person's own checkout", () => {
  it("opens the provider's page for the caller, with their one trial", async () => {
    const { checkouts, trialClaims, post } = stack()

    const response = await post(ANNA, "/checkout", PERSONAL)

    expect([response.status, await response.json()]).toEqual([200, {
      url: "https://pay.example/c",
    }])
    // Exactly these fields: no quantity, since a plan a person pays for is never per member.
    expect(checkouts).toEqual([{
      planId: TEST_USER_PLAN.id,
      period: BillingPeriod.Monthly,
      successUrl: "https://app.example.com/profile/billing?checkout=done",
      cancelUrl: "https://app.example.com/profile/billing",
      reference: "user:1",
      trialDays: 14,
    }])
    expect(trialClaims).toEqual([ANNA])
  })

  it("refuses the free plan, a group's plan and an unknown one, and uses up no trial", async () => {
    const { checkouts, trialClaims, post } = stack()

    for (const planId of ["free", "pro", "gold"]) {
      expect(await refusal(await post(ANNA, "/checkout", { planId }))).toEqual([
        400,
        "UNKNOWN_PLAN",
      ])
    }
    expect([checkouts, trialClaims]).toEqual([[], []])
  })

  it("refuses a period the plan is not sold for, and sells a yearly one that is", async () => {
    const monthlyOnly = stack()
    const yearly = stack({ plans: [{ ...TEST_USER_PLAN, yearlyAmount: 9000 }] })
    const request = { ...PERSONAL, period: BillingPeriod.Yearly }

    expect(await refusal(await monthlyOnly.post(ANNA, "/checkout", request)))
      .toEqual([400, "PERIOD_NOT_OFFERED"])
    expect(monthlyOnly.trialClaims).toEqual([])
    expect((await yearly.post(ANNA, "/checkout", request)).status).toBe(200)
    expect(yearly.checkouts[0]).toMatchObject({
      period: BillingPeriod.Yearly,
      cancelUrl: "https://app.example.com/profile/billing?period=year",
    })
  })

  for (const status of [1, 2, 3, 5, 6] as const) {
    it(`refuses a second plan while the first is ${BillingStatus[status]}`, async () => {
      const { checkouts, trialClaims, post } = stack({
        subscriptions: { [ANNA]: { ...ACTIVE, status } },
      })

      expect(await refusal(await post(ANNA, "/checkout", PERSONAL)))
        .toEqual([409, "PERSONAL_PLAN_EXISTS"])
      expect([checkouts, trialClaims]).toEqual([[], []])
    })
  }

  it("lets a person whose plan ended buy again as the same customer, with no trial", async () => {
    const { checkouts, trialClaims, post } = stack({
      subscriptions: { [ANNA]: { ...ACTIVE, status: BillingStatus.Canceled } },
      customers: { [ANNA]: "cus_anna" },
    })

    expect((await post(ANNA, "/checkout", PERSONAL)).status).toBe(200)
    expect(checkouts[0].customerId).toBe("cus_anna")
    expect(checkouts[0].trialDays).toBeUndefined()
    expect(trialClaims).toEqual([])
  })

  it("gives no trial once a group had it, nor for a plan that offers none", async () => {
    const used = stack({ trialGone: true })
    const none = stack({ plans: [{ ...TEST_USER_PLAN, trialDays: 0 }] })

    expect((await used.post(ANNA, "/checkout", PERSONAL)).status).toBe(200)
    expect((await none.post(ANNA, "/checkout", PERSONAL)).status).toBe(200)

    expect([used.checkouts[0].trialDays, none.checkouts[0].trialDays])
      .toEqual([undefined, undefined])
    expect(none.trialClaims).toEqual([])
  })

  it("follows the deployment's card, promotion code and tax settings", async () => {
    const { checkouts, post } = stack({ trialRequiresCard: false, promotionCodes: true, tax: true })

    await post(ANNA, "/checkout", PERSONAL)

    expect(checkouts[0]).toMatchObject({
      trialDays: 14,
      trialWithoutPaymentMethod: true,
      allowPromotionCodes: true,
      automaticTax: true,
    })
  })

  it("keeps two people's checkouts apart when they send the same idempotency key", async () => {
    const { checkouts, post } = stack()
    const key = { "idempotency-key": "0199f0c4-6a1e-7c2d-9b3a-4d5e6f708192" }

    await post(ANNA, "/checkout", PERSONAL, key)
    await post(BEN, "/checkout", PERSONAL, key)

    expect(checkouts.map(({ reference, idempotencyKey }) => [reference, idempotencyKey])).toEqual([
      ["user:1", "personal:1:0199f0c4-6a1e-7c2d-9b3a-4d5e6f708192"],
      ["user:2", "personal:2:0199f0c4-6a1e-7c2d-9b3a-4d5e6f708192"],
    ])
  })

  it("refuses a body that names another person", async () => {
    const { checkouts, post } = stack()

    expect(await refusal(await post(ANNA, "/checkout", { ...PERSONAL, userId: BEN })))
      .toEqual([400, "INVALID_REQUEST"])
    expect(checkouts).toEqual([])
  })
})

describe("a person's own portal", () => {
  it("opens for the caller's own customer, whoever the body names", async () => {
    const { portals, post } = stack({ customers: { [ANNA]: "cus_anna", [BEN]: "cus_ben" } })

    const response = await post(BEN, "/portal", { userId: ANNA, customerId: "cus_anna" })

    expect(await response.json()).toEqual({ url: "https://pay.example/p" })
    expect(portals).toEqual([{
      customerId: "cus_ben",
      returnUrl: "https://app.example.com/profile/billing",
    }])
  })

  it("refuses a person who never paid, even when someone else has", async () => {
    const { portals, post } = stack({ customers: { [ANNA]: "cus_anna" } })

    expect(await refusal(await post(BEN, "/portal"))).toEqual([409, "PERSONAL_PLAN_MISSING"])
    expect(portals).toEqual([])
  })
})

for (const path of ["/checkout", "/portal"] as const) {
  describe(`POST /billing/personal${path}`, () => {
    const customers = { [ANNA]: "cus_anna" }

    it("answers 401 to a caller who is not signed in", async () => {
      const { checkouts, portals, post } = stack({ customers })

      expect(await refusal(await post(NO_SESSION, path, PERSONAL))).toEqual([401, "AUTH_REQUIRED"])
      expect([checkouts, portals]).toEqual([[], []])
    })

    it("answers 403 to a page of another origin", async () => {
      const { checkouts, portals, post } = stack({ customers })
      const foreign = { origin: "https://evil.example", "sec-fetch-site": "cross-site" }

      expect(await refusal(await post(ANNA, path, PERSONAL, foreign)))
        .toEqual([403, "REQUEST_ORIGIN_INVALID"])
      expect([checkouts, portals]).toEqual([[], []])
    })

    it("answers 404 when this deployment takes no payments", async () => {
      const { post } = stack({ enabled: false })

      expect(await refusal(await post(ANNA, path, PERSONAL))).toEqual([404, "BILLING_DISABLED"])
    })

    it("answers 502 when the provider fails", async () => {
      const { post } = stack({ customers, providerFails: true })

      expect(await refusal(await post(ANNA, path, PERSONAL))).toEqual([502, "PROVIDER_ERROR"])
    })
  })
}
