import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { GroupRole } from "@domain/groups"
import {
  billingWithdrawRequestSchema,
  buildWithdrawalStatement,
  type GroupPurchase,
  readGroupBilling,
  readRecordedWithdrawals,
  readWithdrawableContracts,
  type RecordedWithdrawal,
  toGroupBilling,
  withdrawableContractsOf,
  WITHDRAWAL_WINDOW_DAYS,
} from "./+lib.ts"
import { TEST_PLANS, TEST_PRO_PLAN } from "./test-plans.ts"

const NOW = new Date("2027-01-15T12:00:00.000Z")
const DAYS_AGO = (days: number, offsetMs = 0) =>
  new Date(NOW.getTime() - days * ONE_DAY_IN_MILLISECONDS - offsetMs)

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

const withdrawal = (over: Partial<RecordedWithdrawal> = {}): RecordedWithdrawal => ({
  id: "0199c3a0-0000-7000-8000-000000000099",
  contractKind: "subscription",
  contractId: "sub_1",
  buyerName: "Ada Lovelace",
  buyerEmail: "ada@example.com",
  statement: `I withdraw from Pro (subscription sub_1) for "Family".`,
  submittedAt: DAYS_AGO(1),
  ...over,
})

describe("withdrawableContractsOf", () => {
  it("uses a 14-day window", () => {
    expect(WITHDRAWAL_WINDOW_DAYS).toBe(14)
  })

  it("includes a paid non-handed-over subscription up to exactly 14 days old", () => {
    const paidAt = DAYS_AGO(14)
    const list = withdrawableContractsOf({
      subscription: {
        providerSubscriptionId: "sub_1",
        planId: TEST_PRO_PLAN.id,
        paidAt,
        handedOver: false,
      },
      purchases: [],
      withdrawals: [],
      now: NOW,
      plans: TEST_PLANS,
    })

    expect(list).toEqual([
      {
        kind: "subscription",
        contractId: "sub_1",
        label: TEST_PRO_PLAN.name,
        purchasedAt: paidAt,
        expiresAt: NOW,
      },
    ])
  })

  it("excludes subscriptions older than 14 days, unpaid, in the future, handed over, or already withdrawn", () => {
    const base = {
      providerSubscriptionId: "sub_1",
      planId: TEST_PRO_PLAN.id,
      paidAt: DAYS_AGO(5),
      handedOver: false,
    }
    const cases = [
      { subscription: { ...base, paidAt: DAYS_AGO(14, 1) }, withdrawals: [] },
      { subscription: { ...base, paidAt: null }, withdrawals: [] },
      { subscription: { ...base, paidAt: DAYS_AGO(0, -1000) }, withdrawals: [] },
      { subscription: { ...base, handedOver: true }, withdrawals: [] },
      {
        subscription: base,
        withdrawals: [{ contractKind: "subscription" as const, contractId: "sub_1" }],
      },
    ]
    for (const item of cases) {
      expect(
        withdrawableContractsOf({
          subscription: item.subscription,
          purchases: [],
          withdrawals: item.withdrawals,
          now: NOW,
          plans: TEST_PLANS,
        }),
      ).toEqual([])
    }
  })

  it("includes a paid non-refunded purchase within 14 days and labels plan grants by plan name", () => {
    const bought = purchase({ id: "p_plan", productId: "pro_life" })
    const list = withdrawableContractsOf({
      subscription: null,
      purchases: [
        purchase({ id: "p_credits", productId: "credits", purchasedAt: DAYS_AGO(2).toISOString() }),
        bought,
        purchase({ id: "p_old", purchasedAt: DAYS_AGO(14, 1).toISOString() }),
        purchase({ id: "p_zero", amount: 0 }),
        purchase({ id: "p_refunded", refundedAt: DAYS_AGO(1).toISOString() }),
        purchase({ id: "p_future", purchasedAt: DAYS_AGO(0, -1000).toISOString() }),
        purchase({ id: "p_done" }),
      ],
      withdrawals: [{ contractKind: "purchase", contractId: "p_done" }],
      now: NOW,
      plans: TEST_PLANS,
      products: [{ id: "pro_life", amount: 9900, currency: "EUR", grantsPlan: TEST_PRO_PLAN.id }],
    })

    expect(list.map((entry) => [entry.kind, entry.contractId, entry.label])).toEqual([
      ["purchase", "p_credits", "credits"],
      ["purchase", "p_plan", TEST_PRO_PLAN.name],
    ])
    expect(list[0].expiresAt.getTime() - list[0].purchasedAt.getTime())
      .toBe(14 * ONE_DAY_IN_MILLISECONDS)
  })
})

describe("billingWithdrawRequestSchema", () => {
  it("trims contractId, buyerName and lowercases buyerEmail without requiring a reason", () => {
    const parsed = billingWithdrawRequestSchema({
      contractKind: "purchase",
      contractId: "  0199c3a0-0000-7000-8000-000000000010  ",
      buyerName: "  Ada Lovelace  ",
      buyerEmail: "  Ada@Example.COM  ",
    })
    expect(parsed).toEqual({
      contractKind: "purchase",
      contractId: "0199c3a0-0000-7000-8000-000000000010",
      buyerName: "Ada Lovelace",
      buyerEmail: "ada@example.com",
    })
  })

  it("rejects empty/whitespace names or ids, bad emails, bad kinds, overlong values and unknown fields", () => {
    const valid = {
      contractKind: "subscription",
      contractId: "sub_1",
      buyerName: "Ada Lovelace",
      buyerEmail: "ada@example.com",
    }
    const badInputs = [
      { ...valid, contractKind: "gift" },
      { ...valid, contractId: "   " },
      { ...valid, contractId: "x".repeat(256) },
      { ...valid, buyerName: "" },
      { ...valid, buyerName: "   \t\n  " },
      { ...valid, buyerName: "x".repeat(201) },
      { ...valid, buyerEmail: "not-an-email" },
      { ...valid, buyerEmail: `${"a".repeat(310)}@example.com` },
      { ...valid, reason: "optional not allowed as extra" },
    ]
    for (const input of badInputs) {
      const parsed = billingWithdrawRequestSchema(input)
      expect(parsed instanceof Error || "summary" in parsed).toBe(true)
    }
  })
})

describe("buildWithdrawalStatement", () => {
  it("names buyer, contract label, contract id and group name", () => {
    const statement = buildWithdrawalStatement({
      buyerName: "Ada Lovelace",
      contractKind: "subscription",
      contractId: "sub_123",
      contractLabel: "Pro",
      groupName: "Household",
    })
    expect(statement).toContain("Ada Lovelace")
    expect(statement).toContain("Pro")
    expect(statement).toContain("subscription")
    expect(statement).toContain("sub_123")
    expect(statement).toContain("Household")
  })
})

describe("GroupBilling JSON decoding for withdrawals", () => {
  it("round-trips withdrawableContracts and withdrawals through JSON", () => {
    const base = toGroupBilling(null, GroupRole.OWNER, true, false, NOW, 7, 1)
    const sent = {
      ...base,
      withdrawableContracts: [
        {
          kind: "subscription" as const,
          contractId: "sub_1",
          label: "Pro",
          purchasedAt: DAYS_AGO(2),
          expiresAt: DAYS_AGO(-12),
        },
      ],
      withdrawals: [withdrawal()],
    }
    expect(readGroupBilling(JSON.parse(JSON.stringify(sent)))).toEqual(sent)
  })

  it("drops malformed entries and defaults missing arrays to empty", () => {
    expect(readWithdrawableContracts(undefined)).toEqual([])
    expect(readRecordedWithdrawals("bad")).toEqual([])
    expect(readWithdrawableContracts([{ kind: "other" }])).toEqual([])
    expect(readRecordedWithdrawals([{ ...withdrawal(), submittedAt: "yesterday" }])).toEqual([])
  })
})
