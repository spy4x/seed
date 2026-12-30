/** The billing store under a limited founding rate: a lost place and a saved copy of an offer. */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { ApiResult } from "@spy4x/platform/api"
import { BillingPeriod, type GroupBilling, PRO_PLAN_ID } from "@domain/billing"
import { FREE_OWNER } from "@ui/billing/billing-fixtures.ts"
import { createBillingStore } from "./billing.ts"
import { memoryReads } from "./memory-reads.ts"

const GROUP_ID = "019a0000-0000-7000-8000-00000000000a"
const OFFERED: GroupBilling = { ...FREE_OWNER, foundingOffer: { places: 100, remaining: 63 } }

const read = (billing: GroupBilling): ApiResult<unknown> => ({
  ok: true,
  status: 200,
  data: { billing: structuredClone(billing) },
})
const SOLD_OUT: ApiResult<unknown> = {
  ok: false,
  status: 409,
  error: { message: "sold out", reason: "FOUNDING_SOLD_OUT" },
} as ApiResult<unknown>

/** A store that answers each call with the next of `answers`; a saved copy when `saved` is given. */
function harness(answers: (ApiResult<unknown> | Error | Promise<never>)[], saved?: GroupBilling) {
  const sent: { method: string; body: unknown }[] = []
  const entries = new Map(
    saved ? [[`billing:${GROUP_ID}`, { value: saved as unknown, savedAt: 0 }]] : [],
  )
  const store = createBillingStore(
    <T>(_url: string, init?: RequestInit) => {
      sent.push({
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      })
      const answer = answers.shift() ?? new Error("no answer left")
      return (answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve(answer)) as Promise<
          ApiResult<T>
        >
    },
    () => {},
    saved ? memoryReads(() => 0, entries) : undefined,
    new EventTarget(),
  )
  return { store, sent }
}

describe("a founding place lost at checkout", () => {
  it("sends the flag only for a founding price that was on screen", async () => {
    const { store, sent } = harness([SOLD_OUT, read(FREE_OWNER), SOLD_OUT, read(FREE_OWNER)])
    await store.checkout(GROUP_ID, PRO_PLAN_ID, BillingPeriod.Yearly, true)
    await store.checkout(GROUP_ID, PRO_PLAN_ID, BillingPeriod.Yearly, false)

    expect(sent.filter((call) => call.method === "POST").map((call) => call.body)).toEqual([
      { planId: PRO_PLAN_ID, period: BillingPeriod.Yearly, founding: true },
      { planId: PRO_PLAN_ID, period: BillingPeriod.Yearly },
    ])
  })

  it("drops the offer at once, reads billing again and never retries the checkout", async () => {
    const { store, sent } = harness([read(OFFERED), SOLD_OUT, new Promise<never>(() => {})])
    await store.load(GROUP_ID)
    await store.checkout(GROUP_ID, PRO_PLAN_ID, BillingPeriod.Monthly, true)

    expect(store.current.value?.billing.foundingOffer).toBeNull()
    expect(store.soldOut.value?.groupId).toBe(GROUP_ID)
    expect(store.error.value).toBeNull()
    expect(store.pending.value).toBe(false)
    expect(sent.map((call) => call.method)).toEqual(["GET", "POST", "GET"])
  })
})

describe("a saved copy of an offer", () => {
  it("is marked stale until the server answers", async () => {
    const answer = Promise.withResolvers<never>()
    const { store } = harness([answer.promise], OFFERED)
    const loading = store.load(GROUP_ID)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(store.current.value?.stale).toBe(true)
    answer.resolve(read(OFFERED) as never)
    await loading
    expect(store.current.value?.stale).toBe(false)
    expect(store.current.value?.billing.foundingOffer).toEqual({ places: 100, remaining: 63 })
  })

  it("shows the regular price when the server is unreachable", async () => {
    const { store } = harness([new TypeError("offline")], OFFERED)
    await store.load(GROUP_ID)

    expect(store.current.value?.stale).toBe(false)
    expect(store.current.value?.billing.foundingOffer).toBeNull()
  })
})
