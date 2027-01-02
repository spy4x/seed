/** Product events after returning from checkout or keeping a guest account. */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { BillingStatus, type GroupBilling, PRO_PLAN_ID } from "@domain/billing"
import { FREE_PLAN_ID } from "@domain/billing"
import { configureAnalytics } from "../analytics.ts"
import { billingStore } from "../state/billing.ts"
import { sessionState, type SessionUser } from "../state/session.ts"
import { clearSessionToasts, toasts } from "../state/toasts.ts"
import { GroupBillingView } from "./BillingViews.tsx"
import { KeepView } from "./GuestViews.tsx"

const window = new Window({ url: "http://app.localhost/" })
const NAMES = ["document", "location", "history", "HTMLElement", "Element"] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const realFetch = globalThis.fetch

beforeAll(() => {
  Object.assign(
    globalThis,
    Object.fromEntries(
      NAMES.map((name) => [name, (window as unknown as Record<string, unknown>)[name]]),
    ),
  )
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

const GROUP = "0199f1a2-0000-7000-8000-00000000e2e0"
const PRO: GroupBilling = {
  enabled: true,
  planId: PRO_PLAN_ID,
  ownerPlanId: null,
  status: BillingStatus.Active,
  currentPeriodEnd: new Date("2026-11-04T00:00:00Z"),
  cancelAtPeriodEnd: false,
  cancelAt: null,
  trialEnd: null,
  notice: null,
  owned: false,
  canManage: true,
  subscribed: true,
  hasCustomer: true,
  seatPrice: null,
  founding: false,
  foundingOffer: null,
  period: null,
  gift: null,
  referralCode: null,
  products: [],
  purchases: [],
  notesUsed: null,
  membersUsed: null,
}
const FREE: GroupBilling = { ...PRO, planId: FREE_PLAN_ID, status: null, subscribed: false }
const TRIAL: GroupBilling = {
  ...PRO,
  status: BillingStatus.Trialing,
  trialEnd: new Date("2026-11-18T00:00:00Z"),
}

let root: HTMLElement | null = null
const sentEvents: string[] = []
/** What the API answers for the group's billing; `trial` and anything else answers 404. */
let served: GroupBilling = FREE

beforeAll(() => {
  globalThis.fetch = (input) =>
    Promise.resolve(
      String(input).endsWith(`/billing`) || String(input).includes(`/billing?`)
        ? Response.json({ billing: served })
        : Response.json({ error: { code: `not_found`, message: `No.` } }, { status: 404 }),
    )
  configureAnalytics(
    { origin: "https://stats.example.com", websiteId: GROUP },
    ((_url: string, init?: RequestInit) => {
      sentEvents.push(JSON.parse(String(init?.body)).payload.name)
      return Promise.resolve(new Response("{}"))
    }) as unknown as typeof fetch,
  )
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  sentEvents.length = 0
  served = FREE
  billingStore.reset()
  clearSessionToasts()
})

afterAll(() => {
  globalThis.fetch = realFetch
  configureAnalytics({})
})

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

/** Mount the view and record where it navigates after reading the query string. */
async function mount(path: string, view: VNode) {
  const { hook, history } = memoryLocation({ path, record: true })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() => render(<Router hook={hook}>{view}</Router>, root!))
  await settle()
  return history
}

describe("the Billing tab after the provider's checkout", () => {
  const billing = () => (
    <GroupBillingView groupId={GROUP} groupName="Home" memberCount={1} ownerName={null} />
  )

  it("sends upgraded once, when the plan turns paid and the toast is shown", async () => {
    await mount(`/groups/${GROUP}/billing?checkout=done`, billing())
    expect(sentEvents).toEqual([])

    served = PRO
    await act(() => billingStore.load(GROUP))
    await settle()
    expect(sentEvents).toEqual(["upgraded"])

    await act(() => billingStore.load(GROUP))
    await settle()
    expect(sentEvents).toEqual(["upgraded"])
  })

  it("sends trial-started once for a trial checkout, keeps the trial toast, and ignores reload", async () => {
    const history = await mount(`/groups/${GROUP}/billing?checkout=done`, billing())
    expect(sentEvents).toEqual([])

    served = TRIAL
    await act(() => billingStore.load(GROUP))
    await settle()
    expect(sentEvents).toEqual(["trial-started"])
    expect(toasts.list.value.map((toast) => ({
      dataE2E: toast.dataE2E,
      title: toast.title,
    }))).toEqual([{
      dataE2E: "billing-upgraded",
      title: "Your 14-day Pro trial has started",
    }])

    await act(() => billingStore.load(GROUP))
    await settle()
    expect(sentEvents).toEqual(["trial-started"])

    // A reload opens the stripped address left by replace navigation.
    await act(() => render(null, root!))
    root!.remove()
    await mount(history.at(-1)!, billing())
    expect(sentEvents).toEqual(["trial-started"])
  })

  it("sends nothing when checkout returns while the group is still free", async () => {
    await mount(`/groups/${GROUP}/billing?checkout=done`, billing())
    await act(() => billingStore.load(GROUP))
    await settle()

    expect(sentEvents).toEqual([])
    expect(toasts.list.value).toEqual([])
  })

  it("sends neither upgraded nor trial-started for a one-time purchase return", async () => {
    const before = "0199f1a2-0000-7000-8000-000000000001"
    const after = "0199f1a2-0000-7000-8000-000000000002"
    await mount(`/groups/${GROUP}/billing?purchase=done&after=${before}`, billing())
    expect(sentEvents).toEqual([])

    served = {
      ...FREE,
      purchases: [{
        id: after,
        productId: "lifetime",
        quantity: 1,
        amount: 20000,
        currency: "EUR",
        purchasedAt: "2026-11-04T00:00:00Z",
        refundedAt: null,
      }],
    }
    await act(() => billingStore.load(GROUP))
    await settle()

    expect(toasts.list.value.map((toast) => toast.dataE2E)).toEqual(["purchase-confirmed"])
    expect(sentEvents).toEqual([])
  })

  it("sends nothing on a plain visit to a paid group's tab", async () => {
    served = PRO
    await mount(`/groups/${GROUP}/billing`, billing())

    expect(sentEvents).toEqual([])
  })
})

describe("the keep page, back from a provider", () => {
  it("sends signed-up once when the provider kept the guest's account, and clears the notice", async () => {
    const history = await mount("/keep?oauth=kept", <KeepView />)

    expect(sentEvents).toEqual(["signed-up"])
    expect(history.at(-1)).toBe("/keep")
  })

  it("sends nothing when the provider refused", async () => {
    await mount("/keep?oauth=failed", <KeepView />)

    expect(sentEvents).toEqual([])
  })

  it("sends nothing when the e-mail path comes back, which sent signed-up with its code", async () => {
    await mount("/keep?kept=email", <KeepView />)

    expect(sentEvents).toEqual([])
  })
})

describe("keeping a guest account with a passkey", () => {
  const guest = { id: 7, guestSince: new Date(0) } as SessionUser
  const kept = { id: 7, guestSince: null }
  const other = { id: 8 } as SessionUser
  const initial = sessionState.value
  const credentials = Object.getOwnPropertyDescriptor(navigator, "credentials")
  const scope = globalThis as { PublicKeyCredential?: unknown }
  const original = scope.PublicKeyCredential
  let create: () => Promise<unknown>

  beforeAll(() => {
    scope.PublicKeyCredential = {
      parseCreationOptionsFromJSON: (options: unknown) => options,
      parseRequestOptionsFromJSON: (options: unknown) => options,
    }
    Object.defineProperty(navigator, "credentials", {
      configurable: true,
      value: { create: () => create() },
    })
  })

  afterAll(() => {
    if (original) scope.PublicKeyCredential = original
    else delete scope.PublicKeyCredential
    if (credentials) Object.defineProperty(navigator, "credentials", credentials)
    else delete (navigator as { credentials?: unknown }).credentials
  })

  const cases = [
    ["keeps the guest offline", 0, guest],
    ["keeps the guest on a server error", 503, guest],
    ["accepts the refreshed profile", 200, kept],
    ["does not count an ordinary addition from a stale guest tab", 200, kept, undefined, false],
    ["signs out on refusal", 401, null],
    ["requires the second factor", 202, null],
    ["respects sign-out during a failed refresh", 503, null, null],
    ["respects an account change during a failed refresh", 503, other, other],
    ["does not refresh after cancellation", "cancel", guest],
    ["does not refresh after enrollment fails", "error", guest],
  ] as const
  for (const [name, status, expected, switchTo, converted = true] of cases) {
    it(name, async () => {
      const previous = globalThis.fetch
      sessionState.value = { ...initial, isReady: true, user: guest }
      const seen: (SessionUser | null)[] = []
      const unsubscribe = sessionState.subscribe(({ user }) => seen.push(user))
      let reads = 0
      let attempts = 0
      create = () => {
        attempts++
        return Promise.resolve(status === "cancel" ? null : { toJSON: () => ({ id: "key" }) })
      }
      globalThis.fetch = (input) => {
        const path = String(input)
        if (path.endsWith("/passkeys/add/options")) return Promise.resolve(Response.json({}))
        if (path.endsWith("/passkeys")) {
          const added = { keyId: 1, name: "Key", kept: converted || undefined }
          return Promise.resolve(Response.json(added, {
            status: status === "error" ? 400 : 200,
          }))
        }
        if (path.endsWith("/auth/methods")) {
          return Promise.resolve(Response.json({ methods: [], available: [] }))
        }
        if (!path.endsWith("/auth/me")) return previous(input)
        reads++
        if (switchTo !== undefined) sessionState.value = { ...sessionState.value, user: switchTo }
        if (!status || typeof status === "string") return Promise.reject(new TypeError("offline"))
        return Promise.resolve(Response.json(status === 200 ? kept : {}, { status }))
      }
      try {
        await mount("/keep", <KeepView />)
        await act(() => root!.querySelector<HTMLButtonElement>("[data-e2e=keep-passkey]")!.click())
        await settle()
        await settle()
        const events = converted && typeof status === "number" ? ["signed-up"] : []
        expect(sentEvents).toEqual(events)
        expect(attempts).toBe(1)
        expect(reads).toBe(typeof status === "string" ? 0 : 1)
        expect(sessionState.value.user).toEqual(expected)
        expect(sessionState.value.isMfaRequired).toBe(status === 202)
        if (expected === guest) {
          for (const user of seen) expect(user).toEqual(guest)
        }
        if (switchTo !== undefined) expect(seen.slice(1)).not.toContain(guest)
        if (status === 200) {
          await act(() => render(null, root!))
          root!.remove()
          await mount("/keep", <KeepView />)
          expect(sentEvents).toEqual(events)
        }
      } finally {
        unsubscribe()
        globalThis.fetch = previous
        sessionState.value = initial
      }
    })
  }
})
