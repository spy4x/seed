import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import type { BillingProvider } from "@spy4x/billing"
import { GroupRole } from "@domain/groups"
import {
  BillingGetQuery,
  BillingStatus,
  BillingWithdrawCommand,
  type GroupPurchase,
  PRO_PLAN_ID,
  type RecordedWithdrawal,
  type RecordWithdrawalInput,
  type StoredSubscription,
} from "@domain/billing"
import { createSessionGate } from "../../cqrs/session-gate.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import { roles } from "../../_testing/memory-notes.ts"
import { apiError } from "../../_testing/api-error.ts"
import type { APIContext } from "../../_types.ts"
import { createBillingRoute } from "../../routes/billing.ts"
import { createBillingGetHandler, createBillingWithdrawHandler } from "./handlers.ts"
import { TEST_PLANS } from "../../../../libs/domain/billing/test-plans.ts"

const GROUP = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
const OWNER = 1
const MEMBER = 2
const NOW = new Date("2027-01-15T12:00:00.000Z")
const DAYS_AGO = (days: number) => new Date(NOW.getTime() - days * ONE_DAY_IN_MILLISECONDS)

const sub = (over: Partial<StoredSubscription> = {}): StoredSubscription => ({
  groupId: GROUP,
  providerSubscriptionId: "sub_1",
  planId: PRO_PLAN_ID,
  status: BillingStatus.Active,
  currentPeriodEnd: DAYS_AGO(-15),
  cancelAtPeriodEnd: false,
  cancelAt: null,
  pastDueSince: null,
  trialEnd: null,
  quantity: 1,
  period: 1,
  everActive: true,
  ...over,
})

const purchase = (over: Partial<GroupPurchase> = {}): GroupPurchase => ({
  id: "0199c3a0-0000-7000-8000-000000000010",
  productId: "credits",
  quantity: 1,
  amount: 1500,
  currency: "EUR",
  purchasedAt: DAYS_AGO(3).toISOString(),
  refundedAt: null,
  ...over,
})

function stack({
  subscription = null,
  paidAt = null,
  handedOver = false,
  purchases = [],
  withdrawals = [],
  enabled = true,
  now = NOW,
}: {
  subscription?: StoredSubscription | null
  paidAt?: Date | null
  handedOver?: boolean
  purchases?: GroupPurchase[]
  withdrawals?: RecordedWithdrawal[]
  enabled?: boolean
  now?: Date
} = {}) {
  const stored = [...withdrawals]
  const recordedInputs: RecordWithdrawalInput[] = []
  const groups = roles({
    [`${GROUP}:${OWNER}`]: GroupRole.OWNER,
    [`${GROUP}:${MEMBER}`]: GroupRole.EDITOR,
  })
  const dependencies = {
    billing: {
      get: () => Promise.resolve(subscription),
      subscriptionPaidAtOf: () => Promise.resolve(paidAt),
      withdrawalsOf: () => Promise.resolve([...stored]),
      recordWithdrawal: (input: RecordWithdrawalInput) => {
        recordedInputs.push(input)
        const existing = stored.find((item) =>
          item.contractKind === input.contractKind && item.contractId === input.contractId
        )
        if (existing) return Promise.resolve(existing)
        const created: RecordedWithdrawal = {
          id: input.id,
          contractKind: input.contractKind,
          contractId: input.contractId,
          buyerName: input.buyerName,
          buyerEmail: input.buyerEmail,
          statement: `I, ${input.buyerName}, withdraw from ${input.contractLabel} ` +
            `(${input.contractKind} ${input.contractId}) for "Family".`,
          submittedAt: input.submittedAt,
        }
        stored.push(created)
        return Promise.resolve(created)
      },
      lockedRoleOf: (id: string, userId: number) => groups.roleOf(id, userId),
      customerOf: () => Promise.resolve("cus_1"),
      membersOf: () => Promise.resolve(1),
      handedOver: () => Promise.resolve(handedOver),
      ownerSubscriptionOf: () => Promise.resolve(null),
      giftOf: () => Promise.resolve(null),
      referralCodeOf: () => Promise.resolve("code"),
      purchasesOf: () => Promise.resolve(purchases),
      purchasedProductsOf: () => Promise.resolve([]),
      claimTrial: () => Promise.resolve(true),
      trialOf: () => Promise.resolve(null),
    },
    groups,
    provider: enabled ? ({} as BillingProvider) : null,
    webAppUrl: "https://app.example.com",
    log: () => {},
    graceDays: 7,
    trialRequiresCard: true,
    promotionCodes: false,
    tax: false,
    referrals: false,
    countNotes: () => Promise.resolve(0),
    now: () => now,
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
  const call = (
    userId: number,
    method: string,
    path: string,
    body?: unknown,
    origin = "http://local",
  ) => {
    const app = new Hono<APIContext>()
    app.use("*", async (c, next) => {
      c.set("requestId", "req-withdraw")
      c.set("auth", buildAuthData({ user: { id: userId }, session: { userId } }))
      await next()
    })
    app.route("/groups/:groupId/billing", route)
    return app.request(`http://local/groups/${GROUP}/billing${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        cookie: "sessionIdToken=1:token",
        origin,
        "sec-fetch-site": origin === "http://local" ? "same-origin" : "cross-site",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  }
  return { call, recordedInputs, stored }
}

const VALID_SUB = {
  contractKind: "subscription",
  contractId: "sub_1",
  buyerName: "Ada Lovelace",
  buyerEmail: "ada@example.com",
}

describe("GET /billing withdrawal fields", () => {
  it("returns a paid subscription within 14 days to the owner", async () => {
    const { call } = stack({ subscription: sub(), paidAt: DAYS_AGO(3) })
    const { billing } = await (await call(OWNER, "GET", "")).json()
    expect(billing.withdrawableContracts).toEqual([
      {
        kind: "subscription",
        contractId: "sub_1",
        label: "Pro",
        purchasedAt: DAYS_AGO(3).toISOString(),
        expiresAt: DAYS_AGO(-11).toISOString(),
      },
    ])
  })

  it("returns empty withdrawableContracts when the subscription is older than 14 days", async () => {
    const { call } = stack({ subscription: sub(), paidAt: DAYS_AGO(15) })
    const { billing } = await (await call(OWNER, "GET", "")).json()
    expect(billing.withdrawableContracts).toEqual([])
  })

  it("returns non-refunded one-time purchases within 14 days and excludes refunded ones", async () => {
    const { call } = stack({
      purchases: [
        purchase({ id: "p_ok" }),
        purchase({ id: "p_ref", refundedAt: DAYS_AGO(1).toISOString() }),
      ],
    })
    const { billing } = await (await call(OWNER, "GET", "")).json()
    expect(billing.withdrawableContracts.map((item: { contractId: string }) => item.contractId))
      .toEqual(["p_ok"])
  })

  it("excludes handed-over subscriptions", async () => {
    const { call } = stack({ subscription: sub(), paidAt: DAYS_AGO(2), handedOver: true })
    const { billing } = await (await call(OWNER, "GET", "")).json()
    expect(billing.withdrawableContracts).toEqual([])
  })

  it("returns empty arrays to non-owner members and when billing is off", async () => {
    const existing: RecordedWithdrawal = {
      id: "0199c3a0-0000-7000-8000-0000000000aa",
      contractKind: "subscription",
      contractId: "sub_1",
      buyerName: "Ada",
      buyerEmail: "ada@example.com",
      statement: "statement",
      submittedAt: DAYS_AGO(1),
    }
    const asMember = stack({
      subscription: sub(),
      paidAt: DAYS_AGO(2),
      purchases: [purchase()],
      withdrawals: [existing],
    })
    const memberBody = await (await asMember.call(MEMBER, "GET", "")).json()
    expect(memberBody.billing.withdrawableContracts).toEqual([])
    expect(memberBody.billing.withdrawals).toEqual([])

    const off = stack({
      subscription: sub(),
      paidAt: DAYS_AGO(2),
      purchases: [purchase()],
      withdrawals: [existing],
      enabled: false,
    })
    const offBody = await (await off.call(OWNER, "GET", "")).json()
    expect(offBody.billing.withdrawableContracts).toEqual([])
    expect(offBody.billing.withdrawals).toEqual([])
  })
})

describe("POST /billing/withdraw", () => {
  it("records an eligible subscription withdrawal for the owner", async () => {
    const { call, recordedInputs } = stack({ subscription: sub(), paidAt: DAYS_AGO(2) })
    const res = await call(OWNER, "POST", "/withdraw", VALID_SUB)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.withdrawal).toMatchObject({
      contractKind: "subscription",
      contractId: "sub_1",
      buyerName: "Ada Lovelace",
      buyerEmail: "ada@example.com",
      submittedAt: NOW.toISOString(),
    })
    expect(recordedInputs).toHaveLength(1)
  })

  it("records an eligible one-time purchase withdrawal for the owner", async () => {
    const { call, recordedInputs } = stack({ purchases: [purchase()] })
    const res = await call(OWNER, "POST", "/withdraw", {
      contractKind: "purchase",
      contractId: "0199c3a0-0000-7000-8000-000000000010",
      buyerName: "Ada Lovelace",
      buyerEmail: "ada@example.com",
    })
    expect(res.status).toBe(200)
    expect(recordedInputs[0].contractKind).toBe("purchase")
  })

  it("returns the existing withdrawal on repeat submit even after 14 days", async () => {
    const existing: RecordedWithdrawal = {
      id: "0199c3a0-0000-7000-8000-0000000000aa",
      contractKind: "subscription",
      contractId: "sub_1",
      buyerName: "Ada Lovelace",
      buyerEmail: "ada@example.com",
      statement: "original statement",
      submittedAt: DAYS_AGO(20),
    }
    const { call, recordedInputs } = stack({
      subscription: sub(),
      paidAt: DAYS_AGO(30),
      withdrawals: [existing],
    })
    const res = await call(OWNER, "POST", "/withdraw", VALID_SUB)
    expect(res.status).toBe(200)
    expect((await res.json()).withdrawal).toEqual({
      ...existing,
      submittedAt: existing.submittedAt.toISOString(),
    })
    expect(recordedInputs).toEqual([])
  })

  it("rejects non-owners with 403", async () => {
    const { call } = stack({ subscription: sub(), paidAt: DAYS_AGO(2) })
    const res = await call(MEMBER, "POST", "/withdraw", VALID_SUB)
    expect([res.status, (await apiError(res)).reason]).toEqual([403, "ROLE_INSUFFICIENT"])
  })

  it("rejects ineligible, expired, refunded, handed-over and unknown contracts with 409", async () => {
    const cases = [
      { stack: stack({ subscription: sub(), paidAt: DAYS_AGO(15) }), body: VALID_SUB },
      {
        stack: stack({ subscription: sub(), paidAt: DAYS_AGO(2), handedOver: true }),
        body: VALID_SUB,
      },
      { stack: stack(), body: { ...VALID_SUB, contractId: "sub_missing" } },
      {
        stack: stack({ purchases: [purchase({ refundedAt: DAYS_AGO(1).toISOString() })] }),
        body: {
          ...VALID_SUB,
          contractKind: "purchase",
          contractId: "0199c3a0-0000-7000-8000-000000000010",
        },
      },
    ]
    for (const item of cases) {
      const res = await item.stack.call(OWNER, "POST", "/withdraw", item.body)
      expect([res.status, (await apiError(res)).reason]).toEqual([409, "WITHDRAWAL_NOT_ELIGIBLE"])
    }
  })

  it("rejects invalid payloads with 400", async () => {
    const { call } = stack({ subscription: sub(), paidAt: DAYS_AGO(2) })
    for (
      const body of [
        { ...VALID_SUB, buyerName: "   " },
        { ...VALID_SUB, buyerEmail: "bad" },
        { ...VALID_SUB, contractKind: "other" },
        { ...VALID_SUB, extra: true },
      ]
    ) {
      const res = await call(OWNER, "POST", "/withdraw", body)
      expect([res.status, (await apiError(res)).reason]).toEqual([400, "INVALID_REQUEST"])
    }
  })

  it("rejects wrong origin with 403 and billing off with 404", async () => {
    const wrongOrigin = await stack({ subscription: sub(), paidAt: DAYS_AGO(2) })
      .call(OWNER, "POST", "/withdraw", VALID_SUB, "https://evil.example")
    expect([wrongOrigin.status, (await apiError(wrongOrigin)).reason])
      .toEqual([403, "REQUEST_ORIGIN_INVALID"])

    const off = await stack({ subscription: sub(), paidAt: DAYS_AGO(2), enabled: false })
      .call(OWNER, "POST", "/withdraw", VALID_SUB)
    expect([off.status, (await apiError(off)).reason]).toEqual([404, "BILLING_DISABLED"])
  })
})
