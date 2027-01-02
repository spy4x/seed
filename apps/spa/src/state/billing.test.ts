import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { ApiResult } from "@spy4x/platform/api"
import { BillingPeriod } from "@domain/billing"
import { BILLING_MESSAGES } from "@ui/billing/billing-screen.tsx"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { messageText } from "@ui/shell/message.ts"

const english = (message: Parameters<typeof messageText>[1]) => messageText(ENGLISH, message)
import { type BillingFetch, createBillingStore, readBillingNow } from "./billing.ts"
import type { LocalReads } from "../modules.ts"
import { memoryReads } from "./memory-reads.ts"

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"

interface Call {
  url: string
  method: string
  body: unknown
}

describe("the billing read for one question", () => {
  /** Reads the group's billing from a server that answers `answer`. */
  const readNow = (answer: () => Promise<unknown>) => {
    const urls: string[] = []
    const fetch = (<T>(url: string) => {
      urls.push(url)
      return answer() as Promise<ApiResult<T>>
    }) as BillingFetch
    return readBillingNow(groupId, fetch).then((billing) => ({ urls, billing }))
  }

  it("answers what the server says now", async () => {
    const data = { billing: { ...billingJson, notesUsed: 4 } }
    const { urls, billing } = await readNow(() => Promise.resolve({ ok: true, status: 200, data }))
    expect(urls).toEqual([`/api/groups/${groupId}/billing`])
    expect(billing?.notesUsed).toBe(4)
  })

  it("answers nothing when the server refuses, cannot be reached or cannot be understood", async () => {
    const error = { code: "not_found", message: "Group not found" }
    for (
      const answer of [
        () => Promise.resolve({ ok: false, status: 404, error }),
        () => Promise.reject(new Error("offline")),
        () => Promise.resolve({ ok: true, status: 200, data: { billing: {} } }),
      ]
    ) {
      expect((await readNow(answer)).billing).toBeNull()
    }
  })
})

/** A store over a fake `apiFetch` that answers each call with the next of `answers`. */
function harness(...answers: (ApiResult<unknown> | Error)[]) {
  const calls: Call[] = []
  const left: string[] = []
  let release: () => void = () => {}
  const page = new EventTarget()
  const store = createBillingStore(
    <T>(url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      })
      const answer = answers.shift() ?? new Error("no answer left")
      if (answer instanceof Error) return Promise.reject(answer)
      return new Promise<ApiResult<T>>((resolve) => {
        release = () => resolve(answer as ApiResult<T>)
        if (!held) release()
      })
    },
    (url) => left.push(url),
    undefined,
    page,
  )
  let held = false
  return {
    store,
    calls,
    left,
    page,
    hold: () => (held = true),
    release: () => release(),
  }
}

const billingJson = {
  enabled: true,
  planId: "pro",
  ownerPlanId: null,
  status: 2,
  currentPeriodEnd: "2026-11-01T00:00:00.000Z",
  cancelAtPeriodEnd: false,
  cancelAt: null,
  trialEnd: null,
  notice: null,
  owned: false,
  canManage: true,
  subscribed: true,
  hasCustomer: true,
  seatPrice: { seats: 3, amount: 900, currency: "EUR", period: 1 },
  founding: false,
  foundingOffer: null,
  period: 1,
  gift: null,
  referralCode: null,
  products: [],
  purchases: [],
  notesUsed: null,
  membersUsed: null,
}

describe("billing store", () => {
  it("keeps an offline plan saved before purchases without offering anything for sale", async () => {
    const entries = new Map([
      [`billing:${groupId}`, { value: { planId: "pro", enabled: true }, savedAt: 0 }],
    ])
    const store = createBillingStore(
      () => Promise.reject(new TypeError("offline")),
      () => {},
      memoryReads(() => 0, entries),
    )
    await store.load(groupId)
    expect(store.current.value?.billing).toMatchObject({
      planId: "pro",
      products: [],
      purchases: [],
    })
  })

  it("reads a group's billing and turns the period's end into a date", async () => {
    const { store, calls } = harness({ ok: true, status: 200, data: { billing: billingJson } })

    await store.load(groupId)

    expect(calls).toEqual([{
      url: `/api/groups/${groupId}/billing`,
      method: "GET",
      body: undefined,
    }])
    expect(store.current.value).toEqual({
      groupId,
      billing: { ...billingJson, currentPeriodEnd: new Date("2026-11-01T00:00:00Z") },
      stale: false,
    })
  })

  it("turns the trial's end and the notice's date into dates", async () => {
    const trial = {
      ...billingJson,
      status: 1,
      trialEnd: "2026-10-15T10:00:00.000Z",
      notice: { kind: 1, at: "2026-10-15T10:00:00.000Z", daysLeft: 2 },
    }
    const { store } = harness({ ok: true, status: 200, data: { billing: trial } })

    await store.load(groupId)

    expect(store.current.value?.billing).toMatchObject({
      trialEnd: new Date("2026-10-15T10:00:00Z"),
      notice: { kind: 1, at: new Date("2026-10-15T10:00:00Z"), daysLeft: 2 },
    })
  })

  it("refuses an answer it cannot read, and keeps no billing from it", async () => {
    const { store } = harness({
      ok: true,
      status: 200,
      data: { billing: { ...billingJson, notice: { kind: 9, at: "x", daysLeft: 1 } } },
    })

    await store.load(groupId)

    expect(store.current.value).toBeNull()
    expect(store.error.value?.message).toEqual({ key: BILLING_MESSAGES.unreadable })
  })

  it("posts the chosen plan to the checkout and leaves for the provider's page", async () => {
    const { store, calls, left } = harness({
      ok: true,
      status: 200,
      data: { url: "https://checkout.stripe.com/c/pay/cs_1" },
    })

    await store.checkout(groupId, "pro")

    expect(calls).toEqual([{
      url: `/api/groups/${groupId}/billing/checkout`,
      method: "POST",
      body: { planId: "pro", period: BillingPeriod.Monthly },
    }])
    expect(left).toEqual(["https://checkout.stripe.com/c/pay/cs_1"])
    expect(store.pending.value).toBe(true)
  })

  it("frees the buttons when the browser brings the page back from its cache", async () => {
    const leaveFor = { ok: true, status: 200, data: { url: "https://pay.example/p" } } as const
    const { store, calls, page } = harness(leaveFor, leaveFor)
    await store.checkout(groupId, "pro")

    page.dispatchEvent(Object.assign(new Event(`pageshow`), { persisted: true }))
    expect(store.pending.value).toBe(false)
    await store.checkout(groupId, "pro")

    expect(calls).toHaveLength(2)
  })

  it("keeps the buttons disabled when the page is shown fresh, not from the cache", async () => {
    const { store, page } = harness({
      ok: true,
      status: 200,
      data: { url: "https://pay.example/p" },
    })
    await store.checkout(groupId, "pro")

    page.dispatchEvent(Object.assign(new Event(`pageshow`), { persisted: false }))

    expect(store.pending.value).toBe(true)
  })

  it("posts the yearly period when the owner chose the year", async () => {
    const { store, calls } = harness({
      ok: true,
      status: 200,
      data: { url: "https://checkout.stripe.com/c/pay/cs_1" },
    })

    await store.checkout(groupId, "pro", BillingPeriod.Yearly)

    expect(calls[0].body).toEqual({ planId: "pro", period: BillingPeriod.Yearly })
  })

  it("opens one checkout at a time, however often the plan is chosen", async () => {
    const { store, calls, hold, release } = harness({
      ok: true,
      status: 200,
      data: { url: "https://pay.example/p" },
    })
    hold()

    const first = store.portal(groupId)
    await store.portal(groupId)
    release()
    await first

    expect(calls).toHaveLength(1)
  })

  it("shows a refusal for the group it was for and lets the owner try again", async () => {
    const { store, left } = harness({
      ok: false,
      status: 403,
      error: { status: 403, message: "Only the owner can manage the group's billing" },
    })

    await store.checkout(groupId, "pro")

    expect(store.error.value?.groupId).toBe(groupId)
    expect(english(store.error.value?.message)).toBe(
      "Only the owner can manage the group's billing",
    )
    expect(store.pending.value).toBe(false)
    expect(left).toEqual([])
  })

  it("marks every refusal as new, even when its message repeats", async () => {
    const refusal = {
      ok: false as const,
      status: 409,
      error: { status: 409, message: "The group already has a subscription" },
    }
    const { store } = harness(refusal, refusal)

    await store.checkout(groupId, "pro")
    const first = store.error.value
    await store.checkout(groupId, "pro")

    expect(store.error.value?.message).toEqual(first?.message)
    expect(store.error.value?.id).not.toBe(first?.id)
  })

  it("never leaves for a provider page that is not http or https", async () => {
    const { store, left } = harness({
      ok: true,
      status: 200,
      data: { url: "javascript:alert(1)" },
    })

    await store.portal(groupId)

    expect(left).toEqual([])
    expect(store.error.value?.message).toEqual({ key: BILLING_MESSAGES.unsafePage })
    expect(store.pending.value).toBe(false)
  })

  it("says Stripe's page could not be opened when the call never arrives", async () => {
    const { store } = harness(new TypeError("Failed to fetch"))

    await store.portal(groupId)
    expect(store.error.value?.message).toEqual({ key: BILLING_MESSAGES.portalUnreachable })
    expect(store.pending.value).toBe(false)

    await store.checkout(groupId, "pro")
    expect(store.error.value?.message).toEqual({ key: BILLING_MESSAGES.checkoutUnreachable })
    expect(store.pending.value).toBe(false)
  })

  describe("a one-time purchase", () => {
    const page = { ok: true, status: 200, data: { url: "https://pay.example/p" } } as const

    it("posts the product, names it as opening until the provider's page replaces this one", async () => {
      const { store, calls, left } = harness(page)

      await store.purchase(groupId, "credits")

      expect(calls).toEqual([{
        url: `/api/groups/${groupId}/billing/purchase`,
        method: "POST",
        body: { productId: "credits" },
      }])
      expect(left).toEqual(["https://pay.example/p"])
      expect([store.buying.value, store.pending.value]).toEqual(["credits", true])
    })

    it("opens one page at a time, whichever button is pressed meanwhile", async () => {
      const { store, calls, hold, release } = harness(page)
      hold()

      const first = store.purchase(groupId, "credits")
      await store.purchase(groupId, "gold")
      await store.checkout(groupId, "pro")
      expect(store.buying.value).toBe("credits")
      release()
      await first

      expect(calls).toHaveLength(1)
    })

    it("names no product while a plan's checkout opens, even when Buy is pressed", async () => {
      const { store, calls } = harness(page)
      await store.checkout(groupId, "pro")

      await store.purchase(groupId, "credits")

      expect([store.buying.value, calls.length]).toEqual([null, 1])
    })

    it("says why it was refused or never reached, and frees the button both times", async () => {
      const { store } = harness(
        { ok: false, status: 404, error: { status: 404, message: "No such product" } },
        new TypeError("Failed to fetch"),
      )

      await store.purchase(groupId, "credits")
      expect(english(store.error.value?.message)).toBe("No such product")
      expect([store.buying.value, store.pending.value]).toEqual([null, false])

      await store.purchase(groupId, "credits")
      expect(store.error.value?.message).toEqual({ key: BILLING_MESSAGES.checkoutUnreachable })
      expect([store.buying.value, store.pending.value]).toEqual([null, false])
    })

    it("frees the button when the browser brings the page back, and on sign-out", async () => {
      const { store, page: browser } = harness(page, page)
      await store.purchase(groupId, "credits")
      browser.dispatchEvent(Object.assign(new Event(`pageshow`), { persisted: true }))
      expect(store.buying.value).toBeNull()

      await store.purchase(groupId, "credits")
      store.reset()
      expect(store.buying.value).toBeNull()
    })
  })

  it("reads the person's own trial, and keeps none from an answer it cannot read", async () => {
    const trial = {
      enabled: true,
      used: true,
      groupId: "019a0000-0000-7000-8000-000000000001",
      groupName: "Family",
      days: 14,
    }
    const { store, calls } = harness(
      { ok: true, status: 200, data: { trial } },
      { ok: true, status: 200, data: { trial: { enabled: true, used: "no", days: 14 } } },
    )

    await store.loadTrial()
    expect(calls[0]).toEqual({ url: `/api/billing/trial`, method: "GET", body: undefined })
    expect(store.trial.value).toEqual(trial)

    await store.loadTrial()
    expect(store.trial.value).toBeNull()
  })

  it("forgets everything on sign-out", async () => {
    const { store } = harness({ ok: true, status: 200, data: { billing: billingJson } })
    await store.load(groupId)

    store.reset()

    expect([store.current.value, store.error.value, store.pending.value]).toEqual([
      null,
      null,
      false,
    ])
  })

  describe("an answer for a group the person left", () => {
    const otherGroup = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111003"
    const answer = (billing: unknown): ApiResult<unknown> => ({
      ok: true,
      status: 200,
      data: { billing },
    })

    /** A store whose reads answer only when told to, in the order they were asked. */
    function slow(device?: LocalReads) {
      const reads: PromiseWithResolvers<ApiResult<unknown>>[] = []
      const store = createBillingStore(
        <T>() => {
          const read = Promise.withResolvers<ApiResult<unknown>>()
          reads.push(read)
          return read.promise as Promise<ApiResult<T>>
        },
        () => {},
        device,
      )
      return { store, reads }
    }

    it("drops a slow answer for the earlier group, and keeps the later group's billing", async () => {
      const { store, reads } = slow()
      const first = store.load(groupId)
      const second = store.load(otherGroup)

      reads[1].resolve(answer({ ...billingJson, planId: "team" }))
      await second
      reads[0].resolve(answer(billingJson))
      await first

      expect(store.current.value?.groupId).toBe(otherGroup)
      expect(store.current.value?.billing.planId).toBe("team")
    })

    it("shows no error for an earlier group's read that failed late", async () => {
      const { store, reads } = slow()
      const first = store.load(groupId)
      const second = store.load(otherGroup)

      reads[1].resolve(answer(billingJson))
      await second
      reads[0].reject(new TypeError("Failed to fetch"))
      await first

      expect(store.error.value).toBeNull()
      expect(store.current.value?.groupId).toBe(otherGroup)
    })

    it("shows no device copy of the earlier group", async () => {
      const entries = new Map<string, { value: unknown; savedAt: number }>([
        [`billing:${groupId}`, { value: { planId: "pro" }, savedAt: 0 }],
      ])
      const { store, reads } = slow(memoryReads(() => 0, entries))
      const first = store.load(groupId)
      const second = store.load(otherGroup)
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(store.current.value).toBeNull()
      reads[0].resolve(answer(billingJson))
      reads[1].resolve(answer(billingJson))
      await Promise.all([first, second])
    })
  })
})
