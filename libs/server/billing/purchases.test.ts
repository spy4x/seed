import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type postgres from "postgres"
import { type Product, PURCHASE_LIST_LIMIT } from "@domain/billing"
import { TEST_PLANS } from "../../domain/billing/test-plans.ts"
import { readPurchasesOf } from "./purchases.ts"

const PRODUCTS: Product[] = [
  { id: `credits`, amount: 500, currency: `EUR` },
  { id: `pro-launch`, amount: 4900, currency: `EUR`, grantsPlan: `pro` },
  { id: `pro-once`, amount: 9900, currency: `EUR`, grantsPlan: `pro` },
]

const idOf = (n: number) => `019b0000-0000-7000-8000-${String(n).padStart(12, `0`)}`

interface FakeRow {
  id: string
  productId: string
  quantity: number
  amount: string
  currency: string
  purchasedAt: Date
  refundedAt: Date | null
}

function row(n: number, productId: string, refundedAt: Date | null = null): FakeRow {
  return {
    id: idOf(n),
    productId,
    quantity: 1,
    amount: `9900`,
    currency: `eur`,
    purchasedAt: new Date(`2026-12-24T10:00:00.000Z`),
    refundedAt,
  }
}

function fakeSql(responses: unknown[][]) {
  const calls: { values: unknown[] }[] = []
  const sql = ((_strings: TemplateStringsArray, ...values: unknown[]) => {
    calls.push({ values })
    return Promise.resolve(responses[calls.length - 1] ?? [])
  }) as unknown as postgres.Sql
  return { sql, calls }
}

describe(`readPurchasesOf`, () => {
  it(`marks only the later unrefunded duplicate and skips the older query below the limit`, async () => {
    const { sql, calls } = fakeSql([[row(2, `pro-once`), row(1, `pro-launch`)]])

    const list = await readPurchasesOf(sql, `g1`, TEST_PLANS, PRODUCTS)

    expect(calls).toHaveLength(1)
    expect(list[0].boughtTwice).toBe(true)
    expect(`boughtTwice` in list[1]).toBe(false)
  })

  it(`checks unrefunded purchases older than the window at PURCHASE_LIST_LIMIT`, async () => {
    const windowRows = [
      row(21, `pro-once`),
      row(20, `pro-once`, new Date(`2026-12-25T10:00:00.000Z`)),
      ...Array.from({ length: PURCHASE_LIST_LIMIT - 2 }, (_, i) => row(19 - i, `credits`)),
    ]
    const oldest = windowRows[windowRows.length - 1]
    const { sql, calls } = fakeSql([windowRows, [{ productId: `pro-launch` }]])

    const list = await readPurchasesOf(sql, `g1`, TEST_PLANS, PRODUCTS)

    expect(calls).toHaveLength(2)
    expect(calls[1].values).toEqual([`g1`, oldest.id])
    expect(list[0].boughtTwice).toBe(true)
    expect(`boughtTwice` in list[1]).toBe(false)
    expect(`boughtTwice` in list[2]).toBe(false)
  })

  it(`marks nothing extra when older purchases grant no plan`, async () => {
    const windowRows = [
      row(21, `pro-once`),
      ...Array.from({ length: PURCHASE_LIST_LIMIT - 1 }, (_, i) => row(20 - i, `credits`)),
    ]
    const { sql, calls } = fakeSql([windowRows, [{ productId: `credits` }]])

    const list = await readPurchasesOf(sql, `g1`, TEST_PLANS, PRODUCTS)

    expect(calls).toHaveLength(2)
    expect(`boughtTwice` in list[0]).toBe(false)
  })
})
